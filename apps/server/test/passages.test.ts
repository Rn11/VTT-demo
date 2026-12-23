import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAP,
  newRegionInput,
  type ClientMessage,
  type Message,
  type Region,
  type Scene,
  type ServerMessage,
  type Snapshot,
  type Token,
} from '@vtt/shared';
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

const snap = (m: ServerMessage): Snapshot | null => (m.type === 'snapshot' ? m.state : null);
const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const isError = (m: ServerMessage) => m.type === 'error';
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
/** Letzter Stand einer Figur in den Meldungen. */
const lastOf = (seen: readonly ServerMessage[], id: string) =>
  seen.map(tokOf).findLast((t) => t?.id === id);

/** SL, Alex (Ada) und Bea (Bo) im aktiven Obergeschoss, darunter das Erdgeschoss. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const og = sceneOf(await g.act({ type: 'scene.create', name: 'Oben' }, (m) => !!sceneOf(m)))!.id;
  const eg = sceneOf(
    await g.act(
      { type: 'floor.add', sceneId: og, where: 'below', name: 'Unten' },
      (m) => sceneOf(m)?.name === 'Unten',
    ),
  )!.id;
  const makeToken = async (over: Partial<Extract<ClientMessage, { type: 'token.create' }>>) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: og,
          name: 'Ada',
          assetId: null,
          color: '#aa3333',
          x: 105,
          y: 105,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (m) => tokOf(m)?.name === (over.name ?? 'Ada'),
      ),
    )!;
  const ada = await makeToken({ ownerPlayerId: a.state.me.playerId });
  const bo = await makeToken({ name: 'Bo', y: 245, ownerPlayerId: b.state.me.playerId });
  const region = async (sceneId: string, patch: Partial<Region>, points: number[]) =>
    sceneOf(
      await g.act(
        { type: 'region.save', sceneId, region: { ...newRegionInput(points, 'R'), ...patch } },
        (x) => sceneOf(x)?.id === sceneId,
      ),
    )!.regions.at(-1)!;
  /** Aktion ausführen und alles sammeln, was die SL danach sieht. */
  const run = async (c: Client, msg: ClientMessage) => {
    const [from, fromGm] = [c.messages.length, g.messages.length];
    c.send(msg);
    const own = await c.settle(from);
    expect(own.filter(isError)).toEqual([]);
    return c === g ? own : g.settle(fromGm);
  };
  return { g, a, b, og, eg, ada, bo, makeToken, region, run };
}

describe('Gemeinsam über die Treppe', () => {
  async function stairs(group: boolean) {
    const s = await setup();
    const down = await s.region(s.eg, {}, rect(560, 560, 840, 840));
    await s.region(s.og, { effect: 'teleport', targetId: down.id, group }, rect(300, 50, 440, 300));
    return s;
  }

  it('nimmt alle Spielerfiguren mit, NSC, verborgene und gesperrte bleiben', async () => {
    const { a, b, og, eg, ada, bo, makeToken, run, g } = await stairs(true);
    const orc = await makeToken({ name: 'Ork', y: 385 });
    const spy = await makeToken({
      name: 'Spion',
      y: 455,
      hidden: true,
      ownerPlayerId: b.state.me.playerId,
    });
    const statue = await makeToken({
      name: 'Statue',
      y: 525,
      ownerPlayerId: b.state.me.playerId,
    });
    await g.act({ type: 'token.update', id: statue.id, locked: true }, (m) => !!tokOf(m)?.locked);
    const beaMoves = b.next((m) => snap(m)?.adventure.activeSceneId === eg);
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 350, y: 105 });
    const there = [ada, bo].map((t) => lastOf(seen, t.id)!);
    expect(there.map((t) => t.sceneId)).toEqual([eg, eg]);
    // Nebeneinander statt aufeinander.
    expect(there[0]).not.toMatchObject({ x: there[1]!.x, y: there[1]!.y });
    await beaMoves;
    for (const t of [orc, spy, statue]) expect(lastOf(seen, t.id)).toBeUndefined();
    expect(og).not.toBe(eg);
  });

  it('schmale Treppe: wer keinen Platz mehr hat, steht daneben, nicht aufeinander', async () => {
    const s = await setup();
    const down = await s.region(s.eg, {}, rect(560, 560, 630, 630));
    const way = { effect: 'teleport', targetId: down.id, group: true } as const;
    await s.region(s.og, way, rect(300, 50, 440, 300));
    const seen = await s.run(s.a, { type: 'token.move', id: s.ada.id, x: 350, y: 105 });
    const [first, second] = [s.ada, s.bo].map((t) => lastOf(seen, t.id)!);
    expect(first).toMatchObject({ sceneId: s.eg, x: 595, y: 595 });
    expect(second!.sceneId).toBe(s.eg);
    expect(Math.hypot(second!.x - 595, second!.y - 595)).toBe(70);
  });

  it('ohne den Schalter geht nur die Figur selbst', async () => {
    const { a, eg, ada, bo, run } = await stairs(false);
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 350, y: 105 });
    expect(lastOf(seen, ada.id)!.sceneId).toBe(eg);
    expect(lastOf(seen, bo.id)).toBeUndefined();
  });

  it('im Kampf geht jede Figur für sich', async () => {
    const { g, a, eg, ada, bo, run } = await stairs(true);
    await run(g, {
      type: 'combat.add',
      entries: [ada, bo].map((t) => ({
        name: t.name,
        tokenId: t.id,
        characterId: null,
        hidden: false,
        initiative: 10,
      })),
    });
    await run(g, { type: 'combat.start' });
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 350, y: 105 });
    expect(lastOf(seen, ada.id)!.sceneId).toBe(eg);
    expect(lastOf(seen, bo.id)).toBeUndefined();
  });

  it('ein NSC auf der Treppe zieht die Gruppe nicht mit', async () => {
    const { g, eg, bo, makeToken, run } = await stairs(true);
    const orc = await makeToken({ name: 'Ork', y: 385 });
    const seen = await run(g, { type: 'token.move', id: orc.id, x: 350, y: 105 });
    expect(lastOf(seen, orc.id)!.sceneId).toBe(eg);
    expect(lastOf(seen, bo.id)).toBeUndefined();
  });

  it('gemeinsam gezogene Figuren: wer schon mitgenommen wurde, wird nicht noch einmal gezogen', async () => {
    const { a, eg, ada, makeToken, run } = await stairs(true);
    const wolf = await makeToken({ name: 'Wolf', y: 175, ownerPlayerId: a.state.me.playerId });
    const seen = await run(a, {
      type: 'token.moveMany',
      moves: [
        { id: ada.id, x: 350, y: 105 },
        { id: wolf.id, x: 350, y: 175 },
      ],
    });
    expect([ada, wolf].map((t) => lastOf(seen, t.id)!.sceneId)).toEqual([eg, eg]);
  });

  it('Rückgängig der SL holt die ganze Gruppe zurück', async () => {
    const { g, og, ada, bo, run } = await stairs(true);
    await run(g, { type: 'token.move', id: ada.id, x: 350, y: 105 });
    const seen = await run(g, { type: 'history.undo' });
    expect(lastOf(seen, ada.id)).toMatchObject({ sceneId: og, x: 105, y: 105 });
    expect(lastOf(seen, bo.id)).toMatchObject({ sceneId: og, x: 105, y: 245 });
  });
});

describe('Sturz durch eine Öffnung', () => {
  const HOLE = rect(280, 70, 420, 210);
  async function hole(patch: Partial<Region> = {}) {
    const s = await setup();
    await s.region(s.og, { effect: 'opening', fall: 4, ...patch }, HOLE);
    await s.g.act({ type: 'token.update', id: s.ada.id, hp: 40, hpMax: 40 }, (m) => !!tokOf(m));
    return s;
  }
  const falls = (seen: readonly ServerMessage[]) =>
    seen.map(msgOf).filter((m) => m?.i18n?.key === 'logFall');

  it('landet unten auf demselben Feld, nimmt Schaden und liegt; der Spieler folgt', async () => {
    const { a, b, eg, ada, run } = await hole();
    const follows = a.next((m) => snap(m)?.adventure.activeSceneId === eg);
    const since = b.messages.length;
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 385, y: 105 });
    const [fall] = falls(seen);
    expect(fall!.i18n!.params).toMatchObject({ token: 'Ada', height: '6 m' });
    expect(fall!.roll!.expression).toBe('2d6');
    expect(lastOf(seen, ada.id)).toMatchObject({
      sceneId: eg,
      x: 385,
      y: 105,
      hp: 40 - fall!.roll!.total,
      conditions: ['prone'],
    });
    await follows;
    // Bea oben sieht den Sturz, erfährt aber nichts vom Stockwerk darunter.
    const rest = await b.settle(since);
    expect(falls(rest)).toHaveLength(1);
    expect(JSON.stringify(rest)).not.toContain(eg);
    expect(JSON.stringify([...a.messages, ...b.messages])).not.toContain('"fall":');
  });

  it('weicht unten einer sichtbaren Figur aus', async () => {
    const { a, eg, ada, makeToken, run } = await hole();
    await makeToken({ name: 'Ork', sceneId: eg, x: 385, y: 105 });
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 385, y: 105 });
    const now = lastOf(seen, ada.id)!;
    expect(Math.max(Math.abs(now.x - 385), Math.abs(now.y - 105))).toBe(70);
  });

  it('Falle am Grund löst beim Aufprall aus', async () => {
    const { a, eg, ada, region, run } = await hole();
    await region(eg, { effect: 'trap', visible: false, trap: DEFAULT_TRAP }, HOLE);
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 385, y: 105 });
    const keys = seen.map((m) => msgOf(m)?.i18n?.key).filter(Boolean);
    expect(keys.filter((k) => k === 'logFall' || k === 'logTrap')).toEqual(['logFall', 'logTrap']);
  });

  it('niedrige Öffnung: Landung ohne Schaden', async () => {
    const { a, eg, ada, run } = await hole({ fall: 1 });
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 385, y: 105 });
    expect(falls(seen)[0]!.roll).toBeNull();
    expect(lastOf(seen, ada.id)).toMatchObject({ sceneId: eg, hp: 40, conditions: [] });
  });

  it('darüber fliegen geht, landen darin nicht', async () => {
    const { a, og, eg, ada, run } = await hole();
    await run(a, { type: 'token.elevate', id: ada.id, elevation: 3 });
    const over = await run(a, { type: 'token.move', id: ada.id, x: 385, y: 105 });
    expect(lastOf(over, ada.id)!.sceneId).toBe(og);
    const landed = await run(a, { type: 'token.elevate', id: ada.id, elevation: 0 });
    expect(falls(landed)).toHaveLength(1);
    expect(lastOf(landed, ada.id)!.sceneId).toBe(eg);
  });

  it('hinüber ziehen ist ein Sprung, erst wer darin stehen bleibt, fällt', async () => {
    const { a, og, ada, run } = await hole();
    const seen = await run(a, { type: 'token.move', id: ada.id, x: 525, y: 105 });
    expect(lastOf(seen, ada.id)!.sceneId).toBe(og);
  });

  it('verborgene Figur: nur die SL liest vom Sturz', async () => {
    const { g, b, eg, makeToken, run } = await hole();
    const spy = await makeToken({ name: 'Spion', y: 385, hidden: true });
    const since = b.messages.length;
    const seen = await run(g, { type: 'token.move', id: spy.id, x: 385, y: 105 });
    expect(lastOf(seen, spy.id)!.sceneId).toBe(eg);
    expect(JSON.stringify(await b.settle(since))).not.toContain('Spion');
  });
});
