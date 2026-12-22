import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Message, ServerMessage, Session, SessionPoll } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const HOUR = 3_600_000;
const sessionOf = (m: ServerMessage): Session | null => (m.type === 'schedule' ? m.state : null);
const pollOf = (m: ServerMessage): SessionPoll | null =>
  m.type === 'schedule.poll' ? m.state : null;
const logKey = (m: ServerMessage) =>
  m.type === 'message' ? (m.item as Message).i18n?.key : undefined;
const isError = (m: ServerMessage) => m.type === 'error';
const input = (at: number, title = 'Finale') => ({ at, minutes: 240, title, note: '' });

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const plan = async (at: number, title?: string) =>
    sessionOf(
      await g.act(
        { type: 'schedule.set', session: input(at, title) },
        (m) => sessionOf(m)?.at === at,
      ),
    )!;
  const answer = (at: number) =>
    a.act({ type: 'schedule.answer', at, answer: 'yes' }, (m) =>
      Boolean(sessionOf(m)?.answers[pid('Alex')]),
    );
  return { gm, adv, alex, g, a, b, pid, plan, answer };
}

describe('Terminplanung', () => {
  it('SL plant, Spieler antworten, alle sehen es – auch nach Neuverbinden', async () => {
    const { adv, alex, g, b, pid, plan, answer } = await setup();
    expect(b.state.schedule).toBeNull();
    const at = Date.now() + 24 * HOUR;
    const logged = b.next((m) => logKey(m) === 'logSessionSet');
    await plan(at);
    await logged;
    const seen = b.next((m) => sessionOf(m)?.answers[pid('Alex')] === 'yes');
    const gmSeen = g.next((m) => sessionOf(m)?.answers[pid('Alex')] === 'yes');
    await answer(at);
    await seen;
    await gmSeen;
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.schedule).toMatchObject({ at, answers: { [pid('Alex')]: 'yes' } });
  });

  it('Verschieben setzt Antworten zurück, Text ändern nicht', async () => {
    const { a, g, pid, plan, answer } = await setup();
    const at = Date.now() + 24 * HOUR;
    const first = await plan(at);
    await answer(at);
    const renamed = sessionOf(
      await g.act(
        { type: 'schedule.set', session: input(at, 'Neu') },
        (m) => sessionOf(m)?.title === 'Neu',
      ),
    )!;
    expect(renamed.answers).toEqual({ [pid('Alex')]: 'yes' });
    const moved = await plan(at + HOUR);
    expect(moved).toMatchObject({ id: first.id, revision: 2, answers: {} });
    // Antwort auf den alten Zeitpunkt zählt nicht.
    const err = await a.act({ type: 'schedule.answer', at, answer: 'yes' }, isError);
    expect(err).toMatchObject({ code: 'sessionChanged' });
  });

  it('prüft Rechte und Vergangenheit', async () => {
    const { a, g, plan } = await setup();
    const at = Date.now() + HOUR;
    await plan(at);
    for (const msg of [
      { type: 'schedule.set', session: input(at + HOUR) },
      { type: 'schedule.clear' },
    ] as const)
      expect(await a.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    expect(await g.act({ type: 'schedule.answer', at, answer: 'yes' }, isError)).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await g.act({ type: 'schedule.set', session: input(Date.now() - HOUR) }, isError),
    ).toMatchObject({ code: 'sessionPast' });
  });

  it('nach einer vergangenen Sitzung entsteht ein neuer Termin', async () => {
    const { adv, a, pid, plan } = await setup();
    const past = Date.now() - 24 * HOUR;
    const old = { ...input(past), id: 'alt', revision: 3, answers: { [pid('Alex')]: 'yes' } };
    srv.db
      .prepare('UPDATE adventures SET schedule = ? WHERE id = ?')
      .run(JSON.stringify(old), adv.id);
    expect(await a.act({ type: 'schedule.answer', at: past, answer: 'no' }, isError)).toMatchObject(
      { code: 'sessionPast' },
    );
    const next = await plan(Date.now() + HOUR);
    expect(next).toMatchObject({ revision: 0, answers: {} });
    expect(next.id).not.toBe('alt');
  });

  it('Absagen löscht den Termin, entfernte Spieler verlieren ihre Antwort', async () => {
    const { g, b, pid, plan, answer } = await setup();
    const at = Date.now() + HOUR;
    await plan(at);
    const answered = b.next((m) => sessionOf(m)?.answers[pid('Alex')] === 'yes');
    await answer(at);
    await answered;
    const dropped = b.next((m) => m.type === 'schedule');
    g.send({ type: 'player.remove', id: pid('Alex') });
    expect(sessionOf(await dropped)?.answers).toEqual({});
    const gone = b.next((m) => m.type === 'schedule' && m.state === null);
    const logged = b.next((m) => logKey(m) === 'logSessionCleared');
    g.send({ type: 'schedule.clear' });
    await gone;
    await logged;
    expect(await g.act({ type: 'schedule.clear' }, isError)).toMatchObject({ code: 'notFound' });
  });

  it('Export/Import übernimmt den Termin ohne Antworten', async () => {
    const { gm, adv, plan, answer } = await setup();
    const at = Date.now() + HOUR;
    await plan(at);
    await answer(at);
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(await exp.raw.arrayBuffer())], { type: 'application/zip' }),
      'x.zip',
    );
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    expect(g2.state.schedule).toMatchObject({ at, title: 'Finale', answers: {} });
  });
});

describe('Terminserie', () => {
  const DAY = 24 * HOUR;
  const repeat = { weeks: 1, tz: 'UTC' } as const;

  it('ausfallen lassen: nächste Woche, neue Antworten; doppelter Klick zählt einmal', async () => {
    const { g, a, b, answer } = await setup();
    const at = Date.now() + DAY;
    await g.act(
      { type: 'schedule.set', session: { ...input(at), repeat } },
      (m) => sessionOf(m)?.repeat?.weeks === 1,
    );
    await answer(at);
    expect(await a.act({ type: 'schedule.skip', at }, isError)).toMatchObject({
      code: 'forbidden',
    });
    const seen = b.next((m) => sessionOf(m)?.at === at + 7 * DAY);
    const logged = b.next((m) => logKey(m) === 'logSessionSkipped');
    g.send({ type: 'schedule.skip', at });
    expect(sessionOf(await seen)).toMatchObject({ title: 'Finale', answers: {} });
    await logged;
    expect(await g.act({ type: 'schedule.skip', at }, isError)).toMatchObject({
      code: 'sessionChanged',
    });
  });

  it('nur diesen Termin verschieben lässt die Serie am alten Tag, sonst zieht sie um', async () => {
    const { g } = await setup();
    const at = Date.now() + DAY;
    const set = async (to: number, once?: boolean) =>
      sessionOf(
        await g.act(
          { type: 'schedule.set', session: { ...input(to), repeat }, once },
          (m) => sessionOf(m)?.at === to,
        ),
      )!;
    await set(at);
    expect((await set(at + DAY, true)).repeat?.anchor).toBe(at);
    // Nur der Text ändert sich: der reguläre Tag bleibt.
    const renamed = await g.act(
      { type: 'schedule.set', session: { ...input(at + DAY, 'Neu'), repeat } },
      (m) => sessionOf(m)?.title === 'Neu',
    );
    expect(sessionOf(renamed)?.repeat?.anchor).toBe(at);
    expect((await set(at + 2 * DAY)).repeat?.anchor).toBe(at + 2 * DAY);
  });

  it('nach der Sitzung steht von selbst die nächste an', async () => {
    const { adv, alex, a, pid } = await setup();
    const past = Date.now() - DAY;
    const old = {
      ...input(past),
      id: 'serie',
      revision: 3,
      answers: { [pid('Alex')]: 'yes' },
      repeat: { ...repeat, anchor: past },
    };
    srv.db
      .prepare('UPDATE adventures SET schedule = ? WHERE id = ?')
      .run(JSON.stringify(old), adv.id);
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    const next = past + 7 * DAY;
    expect(again.state.schedule).toMatchObject({ id: 'serie~1', at: next, answers: {} });
    expect(await a.act({ type: 'schedule.answer', at: past, answer: 'no' }, isError)).toMatchObject(
      { code: 'sessionChanged' },
    );
    const ok = await a.act(
      { type: 'schedule.answer', at: next, answer: 'no' },
      (m) => sessionOf(m)?.at === next,
    );
    expect(sessionOf(ok)?.answers).toEqual({ [pid('Alex')]: 'no' });
  });

  it('einmaliger Termin kann nicht ausfallen, nur abgesagt werden', async () => {
    const { g, plan } = await setup();
    const at = Date.now() + DAY;
    await plan(at);
    expect(await g.act({ type: 'schedule.skip', at }, isError)).toMatchObject({
      code: 'sessionNoRepeat',
    });
  });
});

describe('Terminabstimmung', () => {
  const pollInput = (options: number[]) => ({ minutes: 180, title: 'Wann?', note: '', options });

  async function withPoll() {
    const base = await setup();
    const one = Date.now() + 24 * HOUR;
    const two = one + 24 * HOUR;
    const started = base.b.next((m) => logKey(m) === 'logSessionPollStarted');
    const start = async (options: number[]) =>
      pollOf(
        await base.g.act(
          { type: 'schedule.poll.set', poll: pollInput(options) },
          (m) => pollOf(m)?.options.length === options.length,
        ),
      )!;
    await start([two, one]);
    await started;
    const vote = (c: Client, at: number, answer: 'yes' | 'maybe' | 'no', name: string) =>
      c.act(
        { type: 'schedule.poll.vote', at, answer },
        (m) => pollOf(m)?.options.find((o) => o.at === at)?.answers[base.pid(name)] === answer,
      );
    return { ...base, one, two, start, vote };
  }

  it('Spieler stimmen ab, SL übernimmt: Stimmen werden zu Antworten', async () => {
    const { adv, alex, g, a, b, pid, one, two, vote } = await withPoll();
    await vote(a, two, 'yes', 'Alex');
    const last = await vote(b, two, 'maybe', 'Bea');
    expect(pollOf(last)?.options).toEqual([
      { at: one, answers: {} },
      { at: two, answers: { [pid('Alex')]: 'yes', [pid('Bea')]: 'maybe' } },
    ]);
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.sessionPoll?.options).toHaveLength(2);
    const closed = b.next((m) => m.type === 'schedule.poll' && m.state === null);
    const logged = b.next((m) => logKey(m) === 'logSessionPollPicked');
    const planned = b.next((m) => sessionOf(m)?.at === two);
    g.send({ type: 'schedule.poll.pick', at: two });
    expect(sessionOf(await planned)).toMatchObject({
      title: 'Wann?',
      minutes: 180,
      repeat: null,
      answers: { [pid('Alex')]: 'yes', [pid('Bea')]: 'maybe' },
    });
    await closed;
    await logged;
  });

  it('übernommener Vorschlag ersetzt den Serientermin, die Serie bleibt', async () => {
    const { g, one, two } = await withPoll();
    const first = sessionOf(
      await g.act(
        { type: 'schedule.set', session: { ...input(one), repeat: { weeks: 2, tz: 'UTC' } } },
        (m) => sessionOf(m)?.at === one,
      ),
    )!;
    const picked = await g.act(
      { type: 'schedule.poll.pick', at: two },
      (m) => sessionOf(m)?.at === two,
    );
    expect(sessionOf(picked)).toMatchObject({
      id: first.id,
      revision: 1,
      repeat: { weeks: 2, anchor: one },
    });
  });

  it('Ändern behält Stimmen gebliebener Vorschläge', async () => {
    const { a, pid, one, two, start, vote } = await withPoll();
    await vote(a, one, 'no', 'Alex');
    const changed = await start([one, two, two + HOUR]);
    expect(changed.options.map((o) => o.answers)).toEqual([{ [pid('Alex')]: 'no' }, {}, {}]);
  });

  it('prüft Rechte, Auswahl und Vergangenheit', async () => {
    const { g, a, one, two } = await withPoll();
    for (const msg of [
      { type: 'schedule.poll.set', poll: pollInput([one, two]) },
      { type: 'schedule.poll.pick', at: one },
      { type: 'schedule.poll.clear' },
    ] as const)
      expect(await a.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    expect(
      await g.act({ type: 'schedule.poll.vote', at: one, answer: 'yes' }, isError),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await a.act({ type: 'schedule.poll.vote', at: one + 1, answer: 'yes' }, isError),
    ).toMatchObject({ code: 'sessionPollChanged' });
    expect(
      await g.act(
        { type: 'schedule.poll.set', poll: pollInput([Date.now() - HOUR, two]) },
        isError,
      ),
    ).toMatchObject({ code: 'sessionPast' });
  });

  it('entfernte Spieler verlieren ihre Stimmen, Verwerfen löscht', async () => {
    const { g, a, b, pid, one, vote } = await withPoll();
    const voted = b.next((m) => pollOf(m)?.options[0]?.answers[pid('Alex')] === 'yes');
    await vote(a, one, 'yes', 'Alex');
    await voted;
    const dropped = b.next((m) => m.type === 'schedule.poll');
    g.send({ type: 'player.remove', id: pid('Alex') });
    expect(pollOf(await dropped)?.options[0]?.answers).toEqual({});
    await g.act(
      { type: 'schedule.poll.clear' },
      (m) => m.type === 'schedule.poll' && m.state === null,
    );
    expect(await g.act({ type: 'schedule.poll.clear' }, isError)).toMatchObject({
      code: 'notFound',
    });
  });
});
