import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeatReturn, ServerMessage } from '@vtt/shared';
import { MAX_RETURNS, MAX_RETURNS_PER_SOURCE, RETURN_MS, SeatReturns } from '../src/seatReturns';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

/* „Zurück an den Tisch“ (#201): anfragen, Besitzer bestätigt, Platz abholen. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

async function connect(advId: string, agent: Agent, as?: string): Promise<Client> {
  const c = await Client.connect(srv.base, advId, agent, as);
  open.push(c);
  return c;
}

const isReturns = (m: ServerMessage) => m.type === 'returns';
const requests = (m: ServerMessage): SeatReturn[] => (m.type === 'returns' ? m.state : []);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const cem = await joinPlayer(srv.base, adv.inviteToken, 'Cem');
  const g = await connect(adv.id, gm);
  const url = `/api/join/${adv.inviteToken}/return`;
  const seat = g.state.players[0]!.id;
  const ask = async (name = 'Cem') => {
    const device = new Agent(srv.base);
    const told = g.next(isReturns);
    const r = await device.post(url, { name });
    const list = requests(await told);
    return { device, r, request: list[list.length - 1]! };
  };
  const answer = (agent: Agent, id: string, playerId: string | null) =>
    agent.post(`/api/adventures/${adv.id}/returns/${id}`, { playerId });
  return { gm, adv, cem, g, url, seat, ask, answer };
}

describe('Zurück an den Tisch', () => {
  it('gibt nach der Bestätigung den alten Platz samt Charakter zurück', async () => {
    const { gm, adv, g, url, seat, ask, answer } = await setup();
    const { device, r, request } = await ask();
    expect(request).toEqual({ id: expect.any(String), name: 'Cem', code: r.json.code });
    expect((await device.post(`${url}/check`)).json).toEqual({ status: 'waiting' });

    const cleared = g.next(isReturns);
    expect((await answer(gm, request.id, seat)).status).toBe(200);
    expect(requests(await cleared)).toEqual([]);
    expect((await device.post(`${url}/check`)).json).toEqual({
      status: 'confirmed',
      adventureId: adv.id,
    });
    expect((await connect(adv.id, device)).state.me.playerId).toBe(seat);
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM players').get()).toEqual({ n: 1 });
  });

  it('verrät ohne Bestätigung nichts über den Platz', async () => {
    const { adv, url, ask, answer, gm } = await setup();
    const known = await ask('Cem');
    const unknown = await ask('Gibt es nicht');
    for (const { device, r } of [known, unknown]) {
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ code: expect.stringMatching(/^\d{3}$/) });
      expect((await device.post(`${url}/check`)).json).toEqual({ status: 'waiting' });
      expect((await device.get(`/api/join/${adv.inviteToken}`)).json).toEqual({
        adventureId: adv.id,
        adventureName: 'Testabenteuer',
        playerName: null,
        returnCode: r.json.code,
      });
      expect(device.cookies.has(`vtt_p_${adv.id}`)).toBe(false);
      await expect(connect(adv.id, device)).rejects.toThrow('4401');
    }
    // Abgelehnt sieht aus wie abgelaufen oder nie gestellt.
    await answer(gm, known.request.id, null);
    expect((await known.device.post(`${url}/check`)).json).toEqual({ status: 'none' });
    expect((await new Agent(srv.base).post(`${url}/check`)).json).toEqual({ status: 'none' });
  });

  it('fragt nur den Besitzer, auch in seiner Spieleransicht', async () => {
    const { gm, adv, cem, seat, ask, answer } = await setup();
    const invite = await gm.post(`/api/adventures/${adv.id}/cogms`);
    const co = new Agent(srv.base);
    await co.post(`/api${invite.json.path}`, { name: 'Mira' });
    const others = [
      await connect(adv.id, cem),
      await connect(adv.id, co),
      await connect(adv.id, co, seat),
    ];
    const preview = await connect(adv.id, gm, seat);
    const { device, request } = await ask();
    expect((await preview.settle(0)).filter(isReturns).flatMap(requests)).toEqual([request]);
    for (const c of others) expect((await c.settle(0)).some(isReturns)).toBe(false);
    // Wer später kommt, sieht offene Anfragen auch.
    const late = await connect(adv.id, gm);
    expect((await late.settle(0)).filter(isReturns).flatMap(requests)).toEqual([request]);

    for (const agent of [cem, co, device])
      expect((await answer(agent, request.id, seat)).status).toBe(401);
  });

  it('lehnt fremde Plätze und erledigte Anfragen ab', async () => {
    const { gm, seat, ask, answer, url } = await setup();
    const other = await createAdventure(gm);
    await joinPlayer(srv.base, other.inviteToken, 'Fremd');
    const foreign = srv.db.prepare("SELECT id FROM players WHERE name = 'Fremd'").get() as {
      id: string;
    };
    const { device, request } = await ask();
    expect((await answer(gm, request.id, foreign.id)).status).toBe(404);
    expect(
      (await gm.post(`/api/adventures/${other.id}/returns/${request.id}`, { playerId: foreign.id }))
        .json.code,
    ).toBe('returnGone');
    expect((await device.post(`${url}/check`)).json).toEqual({ status: 'waiting' });

    expect((await answer(gm, request.id, seat)).status).toBe(200);
    expect((await answer(gm, request.id, seat)).json.code).toBe('returnGone');
  });

  it('gibt einen inzwischen entfernten Platz nicht heraus', async () => {
    const { gm, g, adv, seat, ask, answer, url } = await setup();
    const { device, request } = await ask();
    await answer(gm, request.id, seat);
    await g.act({ type: 'player.remove', id: seat }, (m) => m.type === 'remove');
    expect((await device.post(`${url}/check`)).json).toEqual({ status: 'none' });
    expect(device.cookies.has(`vtt_p_${adv.id}`)).toBe(false);
  });

  it('bremst, wer die SL immer wieder anklingelt', async () => {
    const { url } = await setup();
    const device = new Agent(srv.base);
    for (let i = 0; i < 10; i++) expect((await device.post(url, { name: 'x' })).status).toBe(200);
    expect((await device.post(url, { name: 'x' })).status).toBe(429);
  });

  it('lässt sich zurückziehen und verfällt mit einem neuen Einladungslink', async () => {
    const { gm, g, adv, ask, url } = await setup();
    const first = await ask();
    const gone = g.next(isReturns);
    expect((await first.device.request('DELETE', url)).status).toBe(200);
    expect(requests(await gone)).toEqual([]);

    const second = await ask();
    const cleared = g.next(isReturns);
    await gm.post(`/api/adventures/${adv.id}/invite`);
    expect(requests(await cleared)).toEqual([]);
    expect((await second.device.post(`${url}/check`)).status).toBe(404);
  });
});

describe('SeatReturns', () => {
  it('ersetzt die frühere Anfrage desselben Geräts', () => {
    const returns = new SeatReturns();
    const first = returns.ask('a', 'Cem', 'ip')!;
    returns.ask('a', 'Cemal', 'ip', first.secret);
    expect(returns.list('a').map((r) => r.name)).toEqual(['Cemal']);
    expect(returns.check('a', first.secret)).toBeNull();
  });

  it('begrenzt offene Anfragen je Absender und Abenteuer', () => {
    const returns = new SeatReturns();
    for (let i = 0; i < MAX_RETURNS_PER_SOURCE; i++)
      expect(returns.ask('a', 'x', 'flut')).not.toBeNull();
    expect(returns.ask('a', 'x', 'flut')).toBeNull();
    for (let i = MAX_RETURNS_PER_SOURCE; i < MAX_RETURNS; i++)
      expect(returns.ask('a', 'x', `ip${i}`)).not.toBeNull();
    expect(returns.ask('a', 'x', 'neu')).toBeNull();
    expect(returns.ask('b', 'x', 'neu')).not.toBeNull();
  });

  it('läuft ab, auch bestätigt, und meldet nur Änderungen an der offenen Liste', () => {
    const returns = new SeatReturns();
    const waiting = returns.ask('a', 'Cem', 'ip', undefined, 0)!;
    const confirmed = returns.ask('b', 'Ada', 'ip', undefined, 0)!;
    expect(returns.decide('b', returns.list('b', 0)[0]!.id, 'p1', 0)).toBe(true);
    expect(returns.check('b', confirmed.secret, RETURN_MS - 1)?.playerId).toBe('p1');
    expect(returns.check('a', confirmed.secret, 1)).toBeNull();

    expect(returns.list('a', RETURN_MS)).toEqual([]);
    expect(returns.check('a', waiting.secret, RETURN_MS)).toBeNull();
    expect(returns.check('b', confirmed.secret, RETURN_MS)).toBeNull();
    expect(returns.sweep(RETURN_MS)).toEqual(['a']);
    expect(returns.sweep(RETURN_MS)).toEqual([]);
  });
});
