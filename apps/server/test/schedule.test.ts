import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Message, ServerMessage, Session } from '@vtt/shared';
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
