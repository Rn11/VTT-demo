import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAP,
  newRegionInput,
  type ClientMessage,
  type Region,
  type Scene,
  type ServerMessage,
  type Snapshot,
  type Token,
} from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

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
const isError = (m: ServerMessage) => m.type === 'error';
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

/** SL + Alex (Ada) + Bea; Erdgeschoss aktiv, darüber ein Obergeschoss mit einem Geist. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const activated = a.next((m) => !!snap(m));
  const eg = sceneOf(await g.act({ type: 'scene.create', name: 'Turm' }, (m) => !!sceneOf(m)))!.id;
  await activated;
  const og = sceneOf(
    await g.act(
      { type: 'floor.add', sceneId: eg, where: 'above', name: 'Turm oben' },
      (m) => sceneOf(m)?.name === 'Turm oben',
    ),
  )!;
  const makeToken = async (over: Partial<Extract<ClientMessage, { type: 'token.create' }>>) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: eg,
          name: 'Ada',
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (m) => tokOf(m)?.name === (over.name ?? 'Ada'),
      ),
    )!;
  const ada = await makeToken({ ownerPlayerId: a.state.me.playerId });
  const ghost = await makeToken({ name: 'Geist', sceneId: og.id, x: 500, y: 500 });
  const region = async (sceneId: string, patch: Partial<Region>, points: number[]) => {
    const m = await g.act(
      { type: 'region.save', sceneId, region: { ...newRegionInput(points, 'R'), ...patch } },
      (x) => sceneOf(x)?.id === sceneId,
    );
    return sceneOf(m)!.regions.at(-1)!;
  };
  return { g, a, b, gm, adv, eg, og, ada, ghost, makeToken, region };
}

describe('Stockwerke verwalten', () => {
  it('legt Stockwerke darüber und darunter an, übernimmt das Raster', async () => {
    const { g, eg, og } = await setup();
    expect(og.level!.floor).toBe(1);
    const base = g.messages.map(sceneOf).findLast((s) => s?.id === eg)!;
    expect(base.level).toEqual({ building: og.level!.building, floor: 0 });
    expect(og.gridSize).toBe(base.gridSize);
    const cellar = sceneOf(
      await g.act(
        { type: 'floor.add', sceneId: og.id, where: 'below', name: 'Keller' },
        (m) => sceneOf(m)?.name === 'Keller',
      ),
    )!;
    expect(cellar.level!.floor).toBe(-1);
  });

  it('übernimmt den Rasterversatz und versetzt Figuren auf dasselbe Feld', async () => {
    const { g, eg, og, ada } = await setup();
    await g.act(
      { type: 'scene.update', id: eg, gridOffsetX: 30, gridOffsetY: 10 },
      (m) => sceneOf(m)?.gridOffsetX === 30,
    );
    const cellar = sceneOf(
      await g.act(
        { type: 'floor.add', sceneId: eg, where: 'below', name: 'Keller' },
        (m) => sceneOf(m)?.name === 'Keller',
      ),
    )!;
    expect(cellar).toMatchObject({ gridOffsetX: 30, gridOffsetY: 10 });
    // Oben beginnt das Raster an der Kartenecke: gleiche Stelle im Feld, um den Versatz verschoben.
    const moved = await g.act(
      { type: 'floor.token', id: ada.id, sceneId: og.id },
      (m) => tokOf(m)?.sceneId === og.id,
    );
    expect(tokOf(moved)).toMatchObject({ x: 70, y: 90 });
  });

  it('tauscht, löst und hängt Szenen an; ein einzelnes Stockwerk ist kein Gebäude', async () => {
    const { g, eg, og } = await setup();
    const shifted = await g.act(
      { type: 'floor.shift', sceneId: eg, dir: 'up' },
      (m) => sceneOf(m)?.id === og.id,
    );
    expect(sceneOf(shifted)!.level!.floor).toBe(0);
    const alone = await g.act(
      { type: 'floor.link', sceneId: og.id, to: null },
      (m) => sceneOf(m)?.id === eg,
    );
    expect(sceneOf(alone)!.level).toBeUndefined();
    const linked = await g.act(
      { type: 'floor.link', sceneId: og.id, to: eg },
      (m) => sceneOf(m)?.id === og.id,
    );
    expect(sceneOf(linked)!.level!.floor).toBe(1);
    const left = await g.act({ type: 'scene.delete', id: og.id }, (m) => sceneOf(m)?.id === eg);
    expect(sceneOf(left)!.level).toBeUndefined();
  });

  it('Spieler dürfen das nicht und erfahren nichts von anderen Stockwerken', async () => {
    const { a, b, g, eg, og, ada } = await setup();
    for (const msg of [
      { type: 'floor.add', sceneId: eg, where: 'above', name: 'x' },
      { type: 'floor.token', id: ada.id, sceneId: og.id },
    ] as const)
      expect(await a.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    await g.settle(g.messages.length);
    for (const c of [a, b]) {
      const all = JSON.stringify(c.messages);
      expect(all).not.toContain(og.id);
      expect(all).not.toContain(og.level!.building);
      expect(all).not.toContain('Geist');
    }
  });
});

describe('Figuren zwischen Stockwerken', () => {
  it('Treppe: Figur wechselt, ihr Spieler folgt, die anderen sehen sie verschwinden', async () => {
    const { a, b, og, eg, ada, ghost, region } = await setup();
    const up = await region(og.id, { name: 'Oben' }, rect(600, 600, 700, 700));
    await region(eg, { effect: 'teleport', targetId: up.id }, rect(300, 50, 400, 150));
    const gone = b.next((m) => m.type === 'remove' && m.kind === 'token' && m.id === ada.id);
    const since = b.messages.length;
    const moved = await a.act({ type: 'token.move', id: ada.id, x: 350, y: 100 }, (m) => !!snap(m));
    const s = snap(moved)!;
    expect(s.adventure.activeSceneId).toBe(og.id);
    // Mitte 650/650, auf das Feld gerückt (Raster 70).
    expect(s.tokens.find((t) => t.id === ada.id)).toMatchObject({ x: 665, y: 665 });
    expect(s.tokens.map((t) => t.id)).toContain(ghost.id);
    expect(s.scenes[0]!.level).toBeUndefined();
    // Die eigene Figur verschwindet dabei nie (sonst ginge die Auswahl verloren).
    expect(a.messages.some((m) => m.type === 'remove' && m.id === ada.id)).toBe(false);
    await gone;
    // Bea erfährt weder das neue Stockwerk noch, dass Alex woanders ist.
    const rest = JSON.stringify(await b.settle(since));
    expect(rest).not.toContain(og.id);
    // Teleportziel bleibt SL-Wissen.
    expect(JSON.stringify(a.messages)).not.toContain(`"targetId":"${up.id}"`);
  });

  it('Gruppe auf der Treppe: alle eigenen Figuren kommen mit', async () => {
    const { a, og, ada, makeToken, region } = await setup();
    const wolf = await makeToken({ name: 'Wolf', ownerPlayerId: a.state.me.playerId, y: 150 });
    const up = await region(og.id, { name: 'Oben' }, rect(600, 600, 700, 700));
    await region(ada.sceneId, { effect: 'teleport', targetId: up.id }, rect(300, 50, 400, 200));
    const from = a.messages.length;
    a.send({
      type: 'token.moveMany',
      moves: [
        { id: ada.id, x: 350, y: 100 },
        { id: wolf.id, x: 350, y: 150 },
      ],
    });
    const seen = await a.settle(from);
    expect(seen.filter(isError)).toEqual([]);
    expect(seen.map(tokOf).findLast((t) => t?.id === wolf.id)!.sceneId).toBe(og.id);
  });

  it('Zuschauer bleibt bei der Gruppe: folgt erst, wenn die letzte Spielerfigur geht', async () => {
    const { g, b, adv, og, ada, makeToken } = await setup();
    const bo = await makeToken({ name: 'Bo', ownerPlayerId: b.state.me.playerId });
    const session = new Agent(srv.base);
    await session.post(`/api/join/${adv.inviteToken}`, { name: 'Bildschirm', spectator: true });
    const tv = await Client.connect(srv.base, adv.id, session);
    open.push(tv);
    const from = tv.messages.length;
    await g.act(
      { type: 'floor.token', id: ada.id, sceneId: og.id },
      (m) => tokOf(m)?.sceneId === og.id,
    );
    expect((await tv.settle(from)).some((m) => snap(m))).toBe(false);
    // Bea ist schon oben: Ihre nachgezogene Figur nimmt die Zuschauer trotzdem mit.
    const bea = b.state.me.playerId!;
    const seen = b.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: bea, sceneId: og.id });
    await seen;
    const next = tv.next((m) => !!snap(m));
    g.send({ type: 'floor.token', id: bo.id, sceneId: og.id });
    const s = snap(await next)!;
    expect(s.adventure.activeSceneId).toBe(og.id);
    expect(s.tokens.map((t) => t.id)).toEqual(expect.arrayContaining([ada.id, bo.id]));
  });

  it('SL setzt Figur um und zurück; Rückgängig und Wiederholen nehmen den Spieler mit', async () => {
    const { g, a, eg, og, ada } = await setup();
    const at = async (msg: ClientMessage) => {
      const next = a.next((m) => !!snap(m));
      g.send(msg);
      return snap(await next)!;
    };
    const there = await at({ type: 'floor.token', id: ada.id, sceneId: og.id });
    expect(there.adventure.activeSceneId).toBe(og.id);
    const undone = await at({ type: 'history.undo' });
    expect(undone.adventure.activeSceneId).toBe(eg);
    expect(undone.tokens.map((t) => t.id)).toEqual([ada.id]);
    const redone = await at({ type: 'history.redo' });
    expect(redone.adventure.activeSceneId).toBe(og.id);
    expect(redone.tokens.map((t) => t.id)).toContain(ada.id);
  });

  it('Rückgängig einer älteren Änderung holt die Figur nicht vom Stockwerk zurück', async () => {
    const { g, a, eg, og, ada, region } = await setup();
    const up = await region(og.id, { name: 'Oben' }, rect(600, 600, 700, 700));
    await region(eg, { effect: 'teleport', targetId: up.id }, rect(300, 50, 400, 150));
    await g.act({ type: 'token.update', id: ada.id, light: 4 }, (m) => tokOf(m)?.light === 4);
    await a.act({ type: 'token.move', id: ada.id, x: 350, y: 100 }, (m) => !!snap(m));
    await g.settle(g.messages.length);
    const back = await g.act({ type: 'history.undo' }, (m) => tokOf(m)?.id === ada.id);
    expect(tokOf(back)).toMatchObject({ light: 0, sceneId: og.id, x: 665, y: 665 });
  });

  it('lehnt Szenen außerhalb des Gebäudes ab', async () => {
    const { g, ada } = await setup();
    const other = sceneOf(
      await g.act({ type: 'scene.create', name: 'Wald' }, (m) => sceneOf(m)?.name === 'Wald'),
    )!.id;
    const err = await g.act({ type: 'floor.token', id: ada.id, sceneId: other }, isError);
    expect(err).toMatchObject({ code: 'notSameBuilding' });
  });
});

describe('Export/Import', () => {
  it('übernimmt Stockwerke, Treppenziele und Höhe mit neuen IDs', async () => {
    const { g, gm, adv, eg, og, ada, region } = await setup();
    const up = await region(og.id, { name: 'Oben' }, rect(600, 600, 700, 700));
    await region(eg, { effect: 'teleport', targetId: up.id }, rect(300, 50, 400, 150));
    await g.act({ type: 'token.elevate', id: ada.id, elevation: 2.5 }, (m) => !!tokOf(m));
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    const zip = new Uint8Array(await exp.raw.arrayBuffer());
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    const low = g2.state.scenes.find((s) => s.name === 'Turm')!;
    const high = g2.state.scenes.find((s) => s.name === 'Turm oben')!;
    expect([low.level!.floor, high.level!.floor]).toEqual([0, 1]);
    expect(low.level!.building).toBe(high.level!.building);
    expect(low.level!.building).not.toBe(og.level!.building);
    expect(low.regions[0]!.targetId).toBe(high.regions[0]!.id);
    expect(g2.state.tokens.find((t) => t.name === 'Ada')!.elevation).toBe(2.5);
  });
});

describe('Höhe', () => {
  const elevated = (id: string) => (m: ServerMessage) => tokOf(m)?.id === id;

  it('Spieler ändern nur die Höhe eigener Figuren; alle sehen sie', async () => {
    const { a, b, ada, makeToken } = await setup();
    const orc = await makeToken({ name: 'Ork', x: 300 });
    const seen = b.next((m) => tokOf(m)?.elevation === 6);
    await a.act({ type: 'token.elevate', id: ada.id, elevation: 6 }, elevated(ada.id));
    await seen;
    const err = await a.act({ type: 'token.elevate', id: orc.id, elevation: 1 }, isError);
    expect(err).toMatchObject({ code: 'forbidden' });
  });

  it('Bodenfalle trifft keine fliegende Figur', async () => {
    const { a, eg, ada, region } = await setup();
    await region(
      eg,
      { effect: 'trap', visible: false, trap: DEFAULT_TRAP },
      rect(300, 50, 400, 150),
    );
    await a.act({ type: 'token.elevate', id: ada.id, elevation: 4 }, elevated(ada.id));
    let since = a.messages.length;
    a.send({ type: 'token.move', id: ada.id, x: 500, y: 100 });
    expect((await a.settle(since, 200)).some((m) => m.type === 'message')).toBe(false);
    // Winzige Höhe zählt als Boden.
    await a.act({ type: 'token.elevate', id: ada.id, elevation: 0.01 }, elevated(ada.id));
    since = a.messages.length;
    a.send({ type: 'token.move', id: ada.id, x: 350, y: 100 });
    expect((await a.settle(since, 200)).some((m) => m.type === 'message')).toBe(true);
  });

  it('Landen in einer Falle löst sie aus', async () => {
    const { a, eg, ada, region } = await setup();
    await region(
      eg,
      { effect: 'trap', visible: false, trap: DEFAULT_TRAP },
      rect(300, 50, 400, 150),
    );
    await a.act({ type: 'token.elevate', id: ada.id, elevation: 4 }, elevated(ada.id));
    await a.act({ type: 'token.move', id: ada.id, x: 350, y: 100 }, elevated(ada.id));
    const sprung = await a.act(
      { type: 'token.elevate', id: ada.id, elevation: 0 },
      (m) => m.type === 'message',
    );
    expect(sprung).toMatchObject({ item: { i18n: { key: 'logTrap' } } });
  });

  it('Nahkampf erreicht ein Ziel hoch darüber nicht', async () => {
    const { g, ada, makeToken } = await setup();
    const orc = await makeToken({ name: 'Ork', x: 170 });
    const attack: ClientMessage = {
      type: 'dice.roll',
      expression: '1d20+5',
      as: orc.id,
      attack: { targetIds: [ada.id], range: { melee: 1.5 } },
    };
    expect((await g.act(attack, (m) => m.type === 'message' || isError(m))).type).toBe('message');
    await g.act({ type: 'token.elevate', id: ada.id, elevation: 4 }, elevated(ada.id));
    expect(await g.act(attack, isError)).toMatchObject({ code: 'outOfReach', params: { dist: 6 } });
  });

  it('im Dunkeln: Fackel zeigt kein Ziel hoch über ihr', async () => {
    const { g, a, eg, ada, makeToken } = await setup();
    await g.act({ type: 'token.update', id: ada.id, light: 4 }, elevated(ada.id));
    const bat = await makeToken({ name: 'Fledermaus', x: 200 });
    await g.act({ type: 'scene.update', id: eg, darkness: 1 }, (m) => sceneOf(m)?.id === eg);
    const hidden = a.next((m) => m.type === 'remove' && m.kind === 'token' && m.id === bat.id);
    g.send({ type: 'token.elevate', id: bat.id, elevation: 40 });
    await hidden;
    const back = a.next((m) => tokOf(m)?.id === bat.id);
    g.send({ type: 'token.elevate', id: bat.id, elevation: 2 });
    await back;
  });
});
