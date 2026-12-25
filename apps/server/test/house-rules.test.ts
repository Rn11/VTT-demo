import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_HOUSE_RULES,
  type ClientMessage,
  type HouseRule,
  type ServerMessage,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

const SECRET = 'Patzer entscheidet die SL heimlich';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isRule = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'houseRule';
const isGone = (m: ServerMessage) => m.type === 'remove' && m.kind === 'houseRule';
const isError = (m: ServerMessage) => m.type === 'error';
const itemOf = (m: ServerMessage) => (m as unknown as { item: HouseRule }).item;

type Create = Extract<ClientMessage, { type: 'houseRule.create' }>;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (agent: typeof gm, id = adv.id) => {
    const c = await Client.connect(srv.base, id, agent);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const add = async (patch: Partial<Create> = {}) =>
    itemOf(
      await g.act(
        { type: 'houseRule.create', title: 'Patzer', body: SECRET, shown: false, ...patch },
        isRule,
      ),
    );
  return { gm, adv, alex, connect, g, a, add };
}

describe('Hausregeln', () => {
  it('vom SL-Schirm erfahren Spieler nichts, auch keine leere Meldung', async () => {
    const { gm, alex, connect, g, a, add } = await setup();
    const since = a.messages.length;
    const { id } = await add();
    await g.act({ type: 'houseRule.update', id, title: 'Pech' }, isRule);
    const other = await add({ title: 'Zweite' });
    await g.act({ type: 'houseRule.delete', id: other.id }, isGone);
    expect((await a.settle(since)).filter((m) => m.type !== 'presence')).toEqual([]);
    expect((await connect(alex)).state.houseRules).toEqual([]);
    expect((await connect(gm)).state.houseRules).toMatchObject([{ id, title: 'Pech' }]);
  });

  it('für alle: Freigeben zeigt sie, Zurücknehmen und Löschen nehmen sie weg', async () => {
    const { g, a, add } = await setup();
    const { id } = await add();
    for (const last of [
      { type: 'houseRule.update', id, shown: false },
      { type: 'houseRule.delete', id },
    ] as const) {
      const told = a.next(isRule);
      g.send({ type: 'houseRule.update', id, shown: true });
      expect(itemOf(await told)).toEqual({ id, title: 'Patzer', body: SECRET, shown: true });
      const gone = a.next(isGone);
      g.send(last);
      expect(await gone).toMatchObject({ id });
    }
  });

  it('nur die SL pflegt sie, Unbekanntes und zu viele weist der Server ab', async () => {
    const { adv, g, a, add } = await setup();
    const { id } = await add({ shown: true });
    for (const msg of [
      { type: 'houseRule.create', title: 'X', body: '', shown: true },
      { type: 'houseRule.update', id, title: 'X' },
      { type: 'houseRule.delete', id },
    ] as const)
      expect(await a.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    expect(await g.act({ type: 'houseRule.delete', id: 'nix' }, isError)).toMatchObject({
      code: 'notFound',
    });
    const insert = srv.db.prepare(
      "INSERT INTO house_rules (id, adventure_id, title, body) VALUES (?, ?, 'x', '')",
    );
    for (let i = 1; i < MAX_HOUSE_RULES; i++) insert.run(`r${i}`, adv.id);
    const full = { type: 'houseRule.create', title: 'X', body: '', shown: true } as const;
    expect(await g.act(full, isError)).toMatchObject({ code: 'tooManyHouseRules' });
  });

  it('Verweise: Ziel nur, wenn für alle; Umbenennen verrät den neuen Namen nicht', async () => {
    const { gm, connect, g, a, add } = await setup();
    const hidden = await add({ title: 'Zeitdruck' });
    const told = a.next(isRule);
    const body = 'Siehe [[Zeitdruck]] und [[Zeitdruck|dort]].';
    const { id } = await add({ title: 'Rasten', body, shown: true });
    expect(itemOf(await told).body).toBe('Siehe Zeitdruck und dort.');

    await g.act({ type: 'houseRule.update', id: hidden.id, title: 'Weltuntergang' }, isRule);
    const now = (await connect(gm)).state.houseRules.find((r) => r.id === id)!;
    expect(now.body).toBe('Siehe [[Weltuntergang|Zeitdruck]] und [[Weltuntergang|dort]].');
    await a.settle(0);
    expect(JSON.stringify(a.messages)).not.toContain('Weltuntergang');

    const linked = a.next((m) => isRule(m) && itemOf(m).id === id);
    g.send({ type: 'houseRule.update', id: hidden.id, shown: true });
    expect(itemOf(await linked).body).toBe(now.body);
  });

  it('Kopie nimmt sie mit', async () => {
    const { gm, adv, connect, add } = await setup();
    await add();
    await add({ title: 'Rasten', body: 'Kurz', shown: true });
    const res = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const copy = await connect(gm, (res.json.adventure as { id: string }).id);
    expect(copy.state.houseRules).toMatchObject([
      { title: 'Patzer', body: SECRET, shown: false },
      { title: 'Rasten', body: 'Kurz', shown: true },
    ]);
  });
});
