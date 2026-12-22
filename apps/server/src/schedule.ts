import {
  followingSession,
  normalizeSession,
  normalizeSessionPoll,
  sessionOver,
  upcomingSession,
  type ClientMessage,
  type Session,
  type SessionAnswer,
  type SessionPoll,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { parseJson } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError, type NewMessage } from './actions';

/** Terminplanung (`adventures.schedule`, shared/schedule.ts): SL setzt, Spieler antworten. */

export type ScheduleMessage = Extract<ClientMessage, { type: `schedule.${string}` }>;

interface ScheduleCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  post: (m: NewMessage) => void;
}

type Store = Pick<ScheduleCtx, 'db' | 'rooms' | 'advId'>;

function load({ db, advId }: Store): Session | null {
  const row = db.prepare('SELECT schedule FROM adventures WHERE id = ?').get(advId) as
    { schedule: string } | undefined;
  return upcomingSession(normalizeSession(parseJson<unknown>(row?.schedule, null)), Date.now());
}

function loadPoll({ db, advId }: Store): SessionPoll | null {
  const row = db.prepare('SELECT session_poll FROM adventures WHERE id = ?').get(advId) as
    { session_poll: string } | undefined;
  return normalizeSessionPoll(parseJson<unknown>(row?.session_poll, null));
}

function save({ db, rooms, advId }: Store, session: Session | null): void {
  db.prepare('UPDATE adventures SET schedule = ? WHERE id = ?').run(JSON.stringify(session), advId);
  rooms.broadcastSchedule(advId, session);
}

function savePoll({ db, rooms, advId }: Store, poll: SessionPoll | null): void {
  db.prepare('UPDATE adventures SET session_poll = ? WHERE id = ?').run(
    JSON.stringify(poll),
    advId,
  );
  rooms.broadcastSessionPoll(advId, poll);
}

/** Ohne Datum im Text: der Server kennt die Zeitzone der Leser nicht. */
const log = (text: string, key: string): NewMessage => ({
  kind: 'system',
  text,
  i18n: { key, params: {} },
  roll: null,
  hidden: false,
  characterName: null,
  target: null,
});

/** Anstehender Termin; nach einer vorbeigegangenen Sitzung beginnt ein neuer statt einer Verschiebung. */
function pending(ctx: ScheduleCtx, now: number): Session | null {
  const stored = load(ctx);
  return stored && !sessionOver(stored, now) ? stored : null;
}

function setSession(ctx: ScheduleCtx, msg: Extract<ScheduleMessage, { type: 'schedule.set' }>) {
  const { repeat, ...input } = msg.session;
  const now = Date.now();
  const current = pending(ctx, now);
  const moved = current?.at !== input.at;
  if (moved && input.at <= now) throw new ActionError('sessionPast');
  // Bleibt der Beginn, bleibt auch der reguläre Tag eines einzeln verschobenen Termins.
  const anchor = current?.repeat && (msg.once || !moved) ? current.repeat.anchor : input.at;
  save(ctx, {
    ...input,
    id: current?.id ?? newId(),
    revision: current ? current.revision + 1 : 0,
    answers: current && !moved ? current.answers : {},
    repeat: repeat ? { ...repeat, anchor } : null,
  });
  if (!current)
    ctx.post(
      log('Nächste Sitzung geplant – bitte im Reiter „Gruppe“ zu- oder absagen.', 'logSessionSet'),
    );
  else if (moved)
    ctx.post(
      log(
        'Nächste Sitzung verschoben – bitte im Reiter „Gruppe“ neu antworten.',
        'logSessionMoved',
      ),
    );
}

function skipSession(ctx: ScheduleCtx, at: number): void {
  const now = Date.now();
  const session = load(ctx);
  if (!session) throw new ActionError('notFound', { what: 'session' });
  // Doppelter Klick darf nicht zwei Termine streichen.
  if (session.at !== at) throw new ActionError('sessionChanged');
  const next = followingSession(session, now);
  if (!next) throw new ActionError('sessionNoRepeat');
  save(ctx, next);
  ctx.post(
    log(
      'Eine Sitzung der Serie fällt aus – bitte im Reiter „Gruppe“ für die nächste antworten.',
      'logSessionSkipped',
    ),
  );
}

function clearSession(ctx: ScheduleCtx): void {
  const session = load(ctx);
  if (!session) throw new ActionError('notFound', { what: 'session' });
  save(ctx, null);
  if (!sessionOver(session, Date.now()))
    ctx.post(log('Nächste Sitzung abgesagt.', 'logSessionCleared'));
}

function answerSession(
  ctx: ScheduleCtx,
  playerId: string,
  msg: Extract<ScheduleMessage, { type: 'schedule.answer' }>,
): void {
  const session = load(ctx);
  if (!session) throw new ActionError('notFound', { what: 'session' });
  if (session.at !== msg.at) throw new ActionError('sessionChanged');
  if (sessionOver(session, Date.now())) throw new ActionError('sessionPast');
  save(ctx, { ...session, answers: { ...session.answers, [playerId]: msg.answer } });
}

function setPoll(
  ctx: ScheduleCtx,
  { options, ...details }: Extract<ScheduleMessage, { type: 'schedule.poll.set' }>['poll'],
): void {
  const now = Date.now();
  const current = loadPoll(ctx);
  const known = new Map(current?.options.map((o) => [o.at, o]));
  if (options.some((at) => at <= now && !known.has(at))) throw new ActionError('sessionPast');
  savePoll(ctx, {
    ...details,
    options: options.toSorted((a, b) => a - b).map((at) => known.get(at) ?? { at, answers: {} }),
  });
  if (!current)
    ctx.post(
      log(
        'Terminabstimmung gestartet – bitte im Reiter „Gruppe“ abstimmen.',
        'logSessionPollStarted',
      ),
    );
}

/** Vorschlag, der zur Wahl steht und noch bevorsteht. */
function openOption(poll: SessionPoll | null, at: number) {
  if (!poll) throw new ActionError('notFound', { what: 'session' });
  const option = poll.options.find((o) => o.at === at);
  if (!option) throw new ActionError('sessionPollChanged');
  if (at <= Date.now()) throw new ActionError('sessionPast');
  return { poll, option };
}

function vote(
  ctx: ScheduleCtx,
  playerId: string,
  msg: Extract<ScheduleMessage, { type: 'schedule.poll.vote' }>,
): void {
  const { poll } = openOption(loadPoll(ctx), msg.at);
  savePoll(ctx, {
    ...poll,
    options: poll.options.map((o) =>
      o.at === msg.at ? { ...o, answers: { ...o.answers, [playerId]: msg.answer } } : o,
    ),
  });
}

/** Ersetzt einen anstehenden Termin; eine Serie läuft danach am gewohnten Tag weiter. */
function pickOption(ctx: ScheduleCtx, at: number): void {
  const { poll, option } = openOption(loadPoll(ctx), at);
  const current = pending(ctx, Date.now());
  save(ctx, {
    at,
    minutes: poll.minutes,
    title: poll.title,
    note: poll.note,
    id: current?.id ?? newId(),
    revision: current ? current.revision + 1 : 0,
    answers: option.answers,
    repeat: current?.repeat ?? null,
  });
  savePoll(ctx, null);
  ctx.post(
    log(
      'Abstimmung beendet, nächste Sitzung steht fest – Termin im Reiter „Gruppe“.',
      'logSessionPollPicked',
    ),
  );
}

function clearPoll(ctx: ScheduleCtx): void {
  if (!loadPoll(ctx)) throw new ActionError('notFound', { what: 'session' });
  savePoll(ctx, null);
}

export function handleSchedule(ctx: ScheduleCtx, msg: ScheduleMessage): void {
  const { viewer } = ctx;
  if (msg.type === 'schedule.answer' || msg.type === 'schedule.poll.vote') {
    if (viewer.role !== 'player') throw new ActionError('forbidden');
    if (msg.type === 'schedule.answer') return answerSession(ctx, viewer.playerId, msg);
    return vote(ctx, viewer.playerId, msg);
  }
  if (viewer.role !== 'gm') throw new ActionError('forbidden');
  switch (msg.type) {
    case 'schedule.set':
      return setSession(ctx, msg);
    case 'schedule.skip':
      return skipSession(ctx, msg.at);
    case 'schedule.clear':
      return clearSession(ctx);
    case 'schedule.poll.set':
      return setPoll(ctx, msg.poll);
    case 'schedule.poll.pick':
      return pickOption(ctx, msg.at);
    case 'schedule.poll.clear':
      return clearPoll(ctx);
  }
}

const without = (answers: Record<string, SessionAnswer>, playerId: string) =>
  Object.fromEntries(Object.entries(answers).filter(([id]) => id !== playerId));

/** Antwort und Stimmen eines entfernten Spielers vergessen. */
export function dropAnswer(store: Store, playerId: string): void {
  const session = load(store);
  if (session && Object.hasOwn(session.answers, playerId))
    save(store, { ...session, answers: without(session.answers, playerId) });
  const poll = loadPoll(store);
  if (poll?.options.some((o) => Object.hasOwn(o.answers, playerId)))
    savePoll(store, {
      ...poll,
      options: poll.options.map((o) => ({ ...o, answers: without(o.answers, playerId) })),
    });
}
