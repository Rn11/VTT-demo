import { normalizeSession, sessionOver, type ClientMessage, type Session } from '@vtt/shared';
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
  return normalizeSession(parseJson<unknown>(row?.schedule, null));
}

function save({ db, rooms, advId }: Store, session: Session | null): void {
  db.prepare('UPDATE adventures SET schedule = ? WHERE id = ?').run(JSON.stringify(session), advId);
  rooms.broadcastSchedule(advId, session);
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

function setSession(
  ctx: ScheduleCtx,
  input: Extract<ScheduleMessage, { type: 'schedule.set' }>['session'],
): void {
  const now = Date.now();
  const stored = load(ctx);
  // Nach einer vorbeigegangenen Sitzung beginnt ein neuer Termin statt einer Verschiebung.
  const current = stored && !sessionOver(stored, now) ? stored : null;
  const moved = current?.at !== input.at;
  if (moved && input.at <= now) throw new ActionError('sessionPast');
  save(ctx, {
    ...input,
    id: current?.id ?? newId(),
    revision: current ? current.revision + 1 : 0,
    answers: current && !moved ? current.answers : {},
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

export function handleSchedule(ctx: ScheduleCtx, msg: ScheduleMessage): void {
  const { viewer } = ctx;
  if (msg.type === 'schedule.answer') {
    if (viewer.role !== 'player') throw new ActionError('forbidden');
    const session = load(ctx);
    if (!session) throw new ActionError('notFound', { what: 'session' });
    if (session.at !== msg.at) throw new ActionError('sessionChanged');
    if (sessionOver(session, Date.now())) throw new ActionError('sessionPast');
    save(ctx, { ...session, answers: { ...session.answers, [viewer.playerId]: msg.answer } });
    return;
  }
  if (viewer.role !== 'gm') throw new ActionError('forbidden');
  if (msg.type === 'schedule.set') return setSession(ctx, msg.session);
  const session = load(ctx);
  if (!session) throw new ActionError('notFound', { what: 'session' });
  save(ctx, null);
  if (!sessionOver(session, Date.now()))
    ctx.post(log('Nächste Sitzung abgesagt.', 'logSessionCleared'));
}

/** Antwort eines entfernten Spielers vergessen. */
export function dropAnswer(store: Store, playerId: string): void {
  const session = load(store);
  if (!session || !Object.hasOwn(session.answers, playerId)) return;
  const answers = Object.fromEntries(
    Object.entries(session.answers).filter(([id]) => id !== playerId),
  );
  save(store, { ...session, answers });
}
