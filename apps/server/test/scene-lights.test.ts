import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LIGHT_PRESETS,
  SCENE_LIGHTS_MAX,
  type ClientMessage,
  type LightPatch,
  type Prefab,
  type Scene,
  type SceneLight,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { emptyLayout } from '../../../packages/shared/src/mapgen/layout';
import { addProp } from '../../../packages/shared/src/mapgen/edit';
import { adventureJson } from '../src/exporter';
import { copyAdventure } from '../src/adventureCopy';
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

const itemsOf = <T>(messages: ServerMessage[], kind: string): T[] =>
  messages.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : []));
const lastLights = (messages: ServerMessage[]) => itemsOf<Scene>(messages, 'scene').at(-1)?.lights;
const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
  const made = await g.act({ type: 'scene.create', name: 'Gruft' }, isScene);
  const sceneId = itemsOf<Scene>([made], 'scene')[0]!.id;
  await g.act({ type: 'scene.update', id: sceneId, gridSize: 50, darkness: 1 }, isScene);
  g.send({ type: 'scene.activate', id: sceneId });
  await g.settle(g.messages.length);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const run = async (msg: ClientMessage) => {
    const [from, fromA] = [g.messages.length, a.messages.length];
    g.send(msg);
    await g.settle(from);
    await a.settle(fromA);
    return { gm: g.messages.slice(from), player: a.messages.slice(fromA) };
  };
  const add = (x: number, y: number) =>
    run({ type: 'light.add', sceneId, x, y, look: LIGHT_PRESETS.torch });
  const update = (id: string, patch: LightPatch) =>
    run({ type: 'light.update', sceneId, id, patch });
  const token = async (name: string, x: number, y: number, owner: string | null) =>
    itemsOf<Token>(
      (
        await run({
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        })
      ).gm,
      'token',
    )[0]!;
  const walls = (list: number[][]) =>
    srv.db.prepare('UPDATE scenes SET walls = ? WHERE id = ?').run(JSON.stringify(list), sceneId);
  return { gm, adv, g, a, me: a.state.me.playerId!, sceneId, run, add, update, token, walls };
}

describe('Feste Lichtquellen', () => {
  it('beleuchten Gegner für Spieler; ausgeschaltet verschwinden beide', async () => {
    const { add, update, token, me } = await setup();
    await token('Held', 200, 500, me);
    await token('Ghul', 700, 500, null);
    const lit = await add(690.4, 500);
    const [light] = lastLights(lit.gm)!;
    expect(light).toMatchObject({ x: 690, y: 500, on: true, kind: 'torch' });
    expect(lastLights(lit.player)).toHaveLength(1);
    expect(itemsOf<Token>(lit.player, 'token').map((t) => t.name)).toEqual(['Ghul']);

    const out = await update(light!.id, { on: false });
    expect(lastLights(out.gm)![0]!.on).toBe(false);
    expect(lastLights(out.player)).toEqual([]);
    expect(out.player.some((m) => m.type === 'remove' && m.kind === 'token')).toBe(true);
  });

  it('verraten sich nicht hinter Wänden, im Nebel oder in vorbereiteten Szenen', async () => {
    const { add, token, me, walls, run, sceneId } = await setup();
    walls([[450, -5000, 450, 5000]]);
    const hero = await token('Held', 200, 500, me);
    const added = await add(700, 500);
    expect(lastLights(added.gm)).toHaveLength(1);
    expect(lastLights(added.player) ?? []).toEqual([]);
    // Durch die Tür getreten: jetzt sichtbar.
    const there = await run({ type: 'token.update', id: hero.id, x: 500, y: 500 } as ClientMessage);
    const moved = lastLights(there.player)
      ? there
      : await run({ type: 'token.move', id: hero.id, x: 500, y: 500 });
    expect(lastLights(moved.player)).toHaveLength(1);
    const fogged = await run({ type: 'fog.update', sceneId, enabled: true, reset: 'hide' });
    expect(lastLights(fogged.player)).toEqual([]);
    const other = await run({ type: 'scene.create', name: 'Später' });
    const otherId = itemsOf<Scene>(other.gm, 'scene')[0]!.id;
    const secret = await run({
      type: 'light.add',
      sceneId: otherId,
      x: 1,
      y: 1,
      look: LIGHT_PRESETS.candle,
    });
    expect(lastLights(secret.gm)).toHaveLength(1);
    expect(secret.player).toEqual([]);
  });

  it('ändert, löscht, nimmt zurück und weist Spieler und Überzahl ab', async () => {
    const { add, a, run, update, sceneId } = await setup();
    const { id } = lastLights((await add(100, 100)).gm)![0]!;
    const changed = await update(id, { radius: 2.5, color: '#00ff00', flicker: false });
    expect(lastLights(changed.gm)![0]).toMatchObject({ radius: 2.5, color: '#00ff00' });
    expect(lastLights((await run({ type: 'light.remove', sceneId, id })).gm)).toEqual([]);
    expect(lastLights((await run({ type: 'history.undo' })).gm)).toHaveLength(1);
    const denied = await a.act(
      { type: 'light.update', sceneId, id, patch: { on: false } },
      (m) => m.type === 'error',
    );
    expect(denied).toMatchObject({ code: 'forbidden' });
    expect(codeOf((await update('fremd', { on: false })).gm)).toBe('notFound');
    const many = Array.from({ length: SCENE_LIGHTS_MAX }, (_, i) => ({ id: `l${i}`, on: true }));
    srv.db.prepare('UPDATE scenes SET lights = ? WHERE id = ?').run(JSON.stringify(many), sceneId);
    expect(codeOf((await add(1, 1)).gm)).toBe('tooManySceneLights');
  });

  it('geht mit Szenenkopie, Baustein, Export und Abenteuerkopie mit', async () => {
    const { add, run, adv, sceneId } = await setup();
    const light = lastLights((await add(100, 100)).gm)![0]!;
    const twin = await run({ type: 'scene.copy', id: sceneId, name: 'Gruft 2', npcs: false });
    const [copied] = lastLights(twin.gm)!;
    expect(copied).toEqual({ ...light, id: copied!.id });
    expect(copied!.id).not.toBe(light.id);
    const saved = await run({
      type: 'prefab.create',
      walls: [],
      doorIds: [],
      pinIds: [],
      lootIds: [],
      sceneId,
      name: 'Leuchter',
      tokenIds: [],
      drawingIds: [],
      regionIds: [],
      propIds: [],
      lightIds: [light.id],
    });
    const prefab = itemsOf<Prefab>(saved.gm, 'prefab')[0]!;
    expect(prefab.lights).toBe(1);
    const placed = await run({ type: 'prefab.place', id: prefab.id, sceneId, x: 625, y: 625 });
    expect(lastLights(placed.gm)).toHaveLength(2);
    expect(lastLights(placed.gm)![1]).toMatchObject({ radius: 4, on: true });
    const { gm_id } = srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string };
    const copyId = await copyAdventure(srv.db, srv.dataDir, {
      sourceId: adv.id,
      gmId: gm_id,
      name: 'Kopie',
      inviteToken: 'kopie-token',
    });
    const copy = adventureJson(srv.db, copyId)!;
    expect(copy.scenes[0]!.lights).toHaveLength(2);
    expect(copy.prefabs![0]!.data.lights).toHaveLength(1);
  });

  it('kommen aus dem Baukasten und überstehen ein Neubauen', async () => {
    const { gm, adv, g, run } = await setup();
    const build = async (sceneId?: string, extra = false) => {
      let layout = addProp(emptyLayout(10, 8, 'stone'), 'torch', 2.5, 1.5);
      if (extra) layout = addProp(layout, 'campfire', 6, 5);
      const from = g.messages.length;
      const r = await gm.post(`/api/adventures/${adv.id}/maps`, { name: 'Bau', layout, sceneId });
      await g.settle(from);
      const row = srv.db.prepare('SELECT lights FROM scenes WHERE id = ?').get(r.json.sceneId) as {
        lights: string;
      };
      return { id: r.json.sceneId as string, lights: JSON.parse(row.lights) as SceneLight[] };
    };
    const first = await build();
    expect(first.lights).toMatchObject([
      { kind: 'torch', x: 175, y: 105, built: { x: 175, y: 105 }, on: true },
    ]);
    await run({
      type: 'light.update',
      sceneId: first.id,
      id: first.lights[0]!.id,
      patch: { on: false, x: 200, y: 105 },
    });
    await run({
      type: 'light.add',
      sceneId: first.id,
      x: 50,
      y: 50,
      look: LIGHT_PRESETS.candle,
    });
    const second = await build(first.id, true);
    expect(second.lights.map((l) => [l.kind, l.on])).toEqual([
      ['candle', true],
      ['torch', false],
      ['hearth', true],
    ]);
    expect(second.lights[1]).toMatchObject({ x: 200, y: 105 });
  });
});
