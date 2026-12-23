import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Character,
  ClientMessage,
  Drawing,
  EntityKind,
  Prefab,
  Region,
  Scene,
  ServerMessage,
  Token,
} from '@vtt/shared';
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

const itemsOf = <T>(messages: ServerMessage[], kind: EntityKind): T[] =>
  messages.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : []));
const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
const region = (id: string, x: number, targetId: string | null): Region => ({
  id,
  name: id,
  points: [x, 200, x + 100, 200, x + 100, 300, x, 300],
  effect: 'teleport',
  visible: false,
  trap: null,
  targetId,
  soundId: null,
  volume: 1,
});

/** Szene (Raster 50) mit Fackelträger samt Bogen, SL-Kreis und zwei verbundenen Regionen. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const addScene = async (name: string, gridSize: number) => {
    const made = await g.act({ type: 'scene.create', name }, isScene);
    const { id } = itemsOf<Scene>([made], 'scene')[0]!;
    await g.act({ type: 'scene.update', id, gridSize }, isScene);
    return id;
  };
  const sceneId = await addScene('Lager', 50);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const run = async (msg: ClientMessage) => {
    const [from, fromA] = [g.messages.length, a.messages.length];
    g.send(msg);
    await g.settle(from);
    await a.settle(fromA);
    return { gm: g.messages.slice(from), player: a.messages.slice(fromA) };
  };
  const token = async (name: string, x: number, extra: Partial<Token> = {}) => {
    const res = await run({
      type: 'token.create',
      sceneId,
      name,
      assetId: null,
      color: '#aa3333',
      x,
      y: 125,
      size: 1,
      hidden: extra.hidden ?? false,
      ownerPlayerId: extra.ownerPlayerId ?? null,
    });
    return itemsOf<Token>(res.gm, 'token')[0]!;
  };
  const made = await run({
    type: 'character.create',
    name: 'Räuber',
    templateId: 'dnd5e',
    ownerPlayerId: null,
  } as ClientMessage);
  const sheet = itemsOf<Character>(made.gm, 'character')[0]!;
  const bandit = await token('Räuber', 125, { hidden: true });
  await run({ type: 'token.update', id: bandit.id, light: 4, characterId: sheet.id });
  const drawn = await run({
    type: 'drawing.create',
    sceneId,
    kind: 'circle',
    points: [150, 150, 200, 150],
    color: '#ffffff',
    width: 4,
    text: '',
    gmOnly: true,
  });
  const circle = itemsOf<Drawing>(drawn.gm, 'drawing')[0]!;
  srv.db
    .prepare('UPDATE scenes SET regions = ? WHERE id = ?')
    .run(JSON.stringify([region('r1', 100, 'r2'), region('r2', 300, 'r1')]), sceneId);
  const create = (patch: Partial<Extract<ClientMessage, { type: 'prefab.create' }>> = {}) =>
    run({
      type: 'prefab.create',
      walls: [],
      doorIds: [],
      pinIds: [],
      lootIds: [],
      sceneId,
      name: 'Wache',
      tokenIds: [bandit.id],
      drawingIds: [circle.id],
      regionIds: ['r1', 'r2'],
      propIds: [],
      lightIds: [],
      ...patch,
    });
  const save = async (patch: Parameters<typeof create>[0] = {}) =>
    itemsOf<Prefab>((await create(patch)).gm, 'prefab')[0]!;
  return { gm, adv, alex, g, a, sceneId, addScene, run, token, sheet, bandit, create, save };
}

const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];

describe('Bausteine', () => {
  it('speichert Figuren, Zeichnungen und Regionen und bleibt bei der SL', async () => {
    const { create, run, adv, alex, a, gm } = await setup();
    const res = await create();
    const prefab = itemsOf<Prefab>(res.gm, 'prefab')[0]!;
    expect(prefab).toMatchObject({ name: 'Wache', tokens: 1, drawings: 1, regions: 2 });
    // Von 100/100 bis 400/300 bei Rastergröße 50.
    expect(prefab.box).toMatchObject({ w: 6, h: 4 });
    expect(res.player).toEqual([]);

    const renamed = await run({ type: 'prefab.rename', id: prefab.id, name: 'Posten' });
    expect(itemsOf<Prefab>(renamed.gm, 'prefab')[0]!.name).toBe('Posten');
    expect(renamed.player).toEqual([]);
    const [p2, g2] = [
      await Client.connect(srv.base, adv.id, alex),
      await Client.connect(srv.base, adv.id, gm),
    ];
    open.push(p2, g2);
    expect(p2.state.prefabs).toEqual([]);
    expect(g2.state.prefabs.map((p) => p.name)).toEqual(['Posten']);

    const denied = await a.act({ type: 'prefab.delete', id: prefab.id }, (m) => m.type === 'error');
    expect(denied).toMatchObject({ code: 'forbidden' });
    const gone = await run({ type: 'prefab.delete', id: prefab.id });
    expect(gone.gm).toContainEqual({ type: 'remove', kind: 'prefab', id: prefab.id });
    expect(gone.player).toEqual([]);
  });

  it('setzt ihn in eine Szene mit anderem Raster, auch wenn das Original gelöscht ist', async () => {
    const { save, run, addScene, bandit, sheet } = await setup();
    const prefab = await save();
    await run({ type: 'token.delete', id: bandit.id });
    await run({ type: 'character.delete', id: sheet.id });
    const target = await addScene('Turm', 100);
    const place: ClientMessage = {
      type: 'prefab.place',
      id: prefab.id,
      sceneId: target,
      x: 610,
      y: 590,
    };
    const res = await run(place);
    const [tok] = itemsOf<Token>(res.gm, 'token');
    const [own] = itemsOf<Character>(res.gm, 'character');
    // Feld 2/2 im Lager lag 3 Felder links und 2 über der Mitte (250/200).
    expect(tok).toMatchObject({ name: 'Räuber', x: 350, y: 450, light: 4, hidden: true });
    expect(tok!.characterId).toBe(own!.id);
    expect(own!.id).not.toBe(sheet.id);
    expect(itemsOf<Drawing>(res.gm, 'drawing')[0]).toMatchObject({
      points: [400, 500, 500, 500],
      gmOnly: true,
      authorId: 'gm',
    });
    const [r1, r2] = itemsOf<Scene>(res.gm, 'scene').at(-1)!.regions;
    expect(r1!.points.slice(0, 2)).toEqual([300, 600]);
    expect(r1!.id).not.toBe('r1');
    expect(r1!.targetId).toBe(r2!.id);
    expect(r2!.targetId).toBe(r1!.id);

    // Zweites Mal: neue Nummer, eigener Bogen.
    const again = await run(place);
    expect(itemsOf<Token>(again.gm, 'token')[0]!.name).toBe('Räuber 2');
    expect(itemsOf<Character>(again.gm, 'character')[0]!.name).toBe('Räuber 2');
  });

  it('verrät Spielern beim Setzen nichts Verdecktes', async () => {
    const { save, run, sceneId } = await setup();
    const prefab = await save({ regionIds: [] });
    const res = await run({ type: 'prefab.place', id: prefab.id, sceneId, x: 500, y: 500 });
    expect(itemsOf<Token>(res.gm, 'token')).toHaveLength(1);
    expect(res.player).toEqual([]);
  });

  it('lässt Figuren der Spieler weg und lehnt leere Bausteine ab', async () => {
    const { a, create, token } = await setup();
    const own = await token('Held', 300, { ownerPlayerId: a.state.me.playerId });
    const only = { tokenIds: [own.id], drawingIds: [], regionIds: [] };
    expect(codeOf((await create(only)).gm)).toBe('prefabEmpty');
  });

  it('nimmt das Setzen in einem Schritt zurück', async () => {
    const { save, run, sceneId } = await setup();
    const prefab = await save();
    const placed = await run({ type: 'prefab.place', id: prefab.id, sceneId, x: 500, y: 500 });
    const id = itemsOf<Token>(placed.gm, 'token')[0]!.id;
    const undone = await run({ type: 'history.undo' });
    expect(undone.gm).toContainEqual({ type: 'remove', kind: 'token', id });
    expect(itemsOf<Scene>(undone.gm, 'scene')[0]!.regions).toHaveLength(2);
  });

  it('setzt ganz oder gar nicht, wenn die Szene voll ist', async () => {
    const { save, run, sceneId } = await setup();
    const prefab = await save();
    const many = Array.from({ length: 99 }, (_, i) => region(`x${i}`, 0, null));
    srv.db.prepare('UPDATE scenes SET regions = ? WHERE id = ?').run(JSON.stringify(many), sceneId);
    const count = () =>
      (srv.db.prepare('SELECT COUNT(*) AS n FROM tokens').get() as { n: number }).n;
    const before = count();
    const res = await run({ type: 'prefab.place', id: prefab.id, sceneId, x: 500, y: 500 });
    expect(codeOf(res.gm)).toBe('tooManyRegions');
    expect(count()).toBe(before);
  });

  it('geht mit Export und Kopie des Abenteuers mit', async () => {
    const { save, adv } = await setup();
    await save();
    const { gm_id } = srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string };
    const copyId = await copyAdventure(srv.db, srv.dataDir, {
      sourceId: adv.id,
      gmId: gm_id,
      name: 'Kopie',
      inviteToken: 'kopie-token',
    });
    const prefabs = (id: string) => adventureJson(srv.db, id)!.prefabs;
    expect(prefabs(copyId)).toHaveLength(1);
    expect(prefabs(copyId)).toEqual(prefabs(adv.id));
  });
});
