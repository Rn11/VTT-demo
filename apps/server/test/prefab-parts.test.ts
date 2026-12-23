import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Character,
  ClientMessage,
  Door,
  EntityKind,
  LibraryPrefab,
  LootPile,
  Pin,
  Prefab,
  Scene,
  SceneProp,
  ServerMessage,
  Token,
  Wall,
} from '@vtt/shared';
import { copyAdventure } from '../src/adventureCopy';
import { prefabDataSchema } from '../src/prefabData';
import { turnPrefab } from '../src/prefabTurn';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Bausteine mit Wänden, Türen, Beute, Notizen und Reitern; drehen; in andere Abenteuer (#178). */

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
const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];

/** Raum von 100/100 bis 300/200 (Raster 50): Setzstelle ist 200/150. */
const WALLS: Wall[] = [
  [100, 100, 300, 100],
  [300, 100, 300, 200],
  [100, 200, 300, 200, 1.5],
];
const OUTSIDE: Wall = [900, 900, 950, 900];
const DOOR: Door = {
  ...{ id: 'd1', x1: 100, y1: 100, x2: 100, y2: 200, open: false },
  ...{ locked: true, known: true, pickDc: 15 },
};
const PILE: LootPile = {
  ...{ id: 'l1', x: 125, y: 125, title: 'Truhe', icon: 'chest', state: 'hidden' },
  ...{ coins: 12, items: [{ id: 'i1', name: 'Seil', qty: 2, note: '' }], rev: 4 },
};
const pin = (handoutId: string | null): Pin => ({
  ...{ id: 'p1', x: 275, y: 175, title: 'Altar', text: 'Riecht nach Blut.' },
  ...{ icon: 'secret', visible: false, handoutId },
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (id: string, who = gm) => {
    const c = await Client.connect(srv.base, id, who);
    open.push(c);
    return c;
  };
  const g = await connect(adv.id);
  const a = await connect(adv.id, alex);
  const run = async (msg: ClientMessage, by = g) => {
    const [from, fromA] = [by.messages.length, a.messages.length];
    by.send(msg);
    await by.settle(from, 30);
    return { gm: by.messages.slice(from), player: a.messages.slice(fromA) };
  };
  const addScene = async (name: string, by = g) => {
    const { id } = itemsOf<Scene>((await run({ type: 'scene.create', name }, by)).gm, 'scene')[0]!;
    await run({ type: 'scene.update', id, gridSize: 50 }, by);
    return id;
  };
  const sceneId = await addScene('Lager');
  await run({ type: 'handout.create', title: 'Brief', body: 'x', assetId: null });
  const handout = srv.db.prepare('SELECT id FROM handouts').get() as { id: string } | undefined;
  const put = (id: string, cols: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(cols))
      srv.db.prepare(`UPDATE scenes SET ${k} = ? WHERE id = ?`).run(JSON.stringify(v), id);
  };
  const stored = <T>(id: string, col: string): T[] =>
    JSON.parse(
      (srv.db.prepare(`SELECT ${col} AS v FROM scenes WHERE id = ?`).get(id) as { v: string }).v,
    ) as T[];
  put(sceneId, {
    walls: [...WALLS, OUTSIDE],
    doors: [DOOR],
    loot: [PILE],
    pins: [pin(handout?.id ?? null)],
  });
  const token = async (name: string, x: number, extra: object = {}) => {
    const res = await run({
      ...{ type: 'token.create', sceneId, name, assetId: null, color: '#aa3333' },
      ...{ x, y: 125, size: 1, hidden: false, ownerPlayerId: null, ...extra },
    } as ClientMessage);
    return itemsOf<Token>(res.gm, 'token')[0]!;
  };
  const create = (patch: Partial<Extract<ClientMessage, { type: 'prefab.create' }>> = {}) =>
    run({
      ...{ type: 'prefab.create', sceneId, name: 'Kammer', tokenIds: [], drawingIds: [] },
      ...{ regionIds: [], propIds: [], lightIds: [] },
      walls: WALLS.map(([x1, y1, x2, y2]) => [x1, y1, x2, y2]),
      ...{ doorIds: ['d1'], pinIds: ['p1'], lootIds: ['l1'] },
      ...patch,
    });
  const save = async (patch: Parameters<typeof create>[0] = {}) =>
    itemsOf<Prefab>((await create(patch)).gm, 'prefab')[0]!;
  const place = (id: string, target: string, turn?: number, by = g) =>
    run(
      {
        ...{ type: 'prefab.place', id, sceneId: target, x: 500, y: 500 },
        ...(turn === undefined ? {} : { turn }),
      },
      by,
    );
  return {
    ...{ gm, adv, alex, g, a, sceneId, handoutId: handout?.id ?? null },
    ...{ connect, run, addScene, token, create, save, place, put, stored },
  };
}

describe('Baustein mit Wänden, Türen, Beute und Notizen', () => {
  it('speichert nur Gewähltes und setzt es mit neuen IDs in eine andere Szene', async () => {
    const { save, place, addScene, stored, handoutId } = await setup();
    const prefab = await save();
    expect(prefab).toMatchObject({ walls: 3, doors: 1, pins: 1, loot: 1, tokens: 0 });
    expect(prefab.box).toEqual({ x: -2, y: -1, w: 4, h: 2 });
    const target = await addScene('Turm');
    const res = await place(prefab.id, target);

    expect(stored<Wall>(target, 'walls')).toEqual([
      [400, 450, 600, 450],
      [600, 450, 600, 550],
      [400, 550, 600, 550, 1.5],
    ]);
    const [door] = stored<Door>(target, 'doors');
    expect(door).toMatchObject({ x1: 400, y1: 450, x2: 400, y2: 550, locked: true, pickDc: 15 });
    expect(door!.known).toBeUndefined();
    const [pile] = stored<LootPile>(target, 'loot');
    expect(pile).toMatchObject({ x: 425, y: 475, coins: 12, state: 'hidden', rev: 0 });
    expect(pile!.items[0]).toMatchObject({ name: 'Seil', qty: 2 });
    const [note] = stored<Pin>(target, 'pins');
    expect(handoutId).not.toBeNull();
    expect(note).toMatchObject({ x: 575, y: 525, title: 'Altar', handoutId });
    for (const [now, old] of [
      [door!.id, 'd1'],
      [pile!.id, 'l1'],
      [pile!.items[0]!.id, 'i1'],
      [note!.id, 'p1'],
    ])
      expect(now).not.toBe(old);
    // Vorbereitete Szene: Spieler erfahren nichts.
    expect(res.player).toEqual([]);
  });

  it('verrät Spielern auf ihrer Szene weder Beute noch Notiz noch SG', async () => {
    const { save, place, sceneId } = await setup();
    const res = await place((await save()).id, sceneId);
    const text = JSON.stringify(res.player);
    for (const secret of ['Truhe', 'Seil', 'Altar', 'Blut', 'pickDc', 'Kammer'])
      expect(text).not.toContain(secret);
  });

  it('löst die Verknüpfung zu einem gelöschten Handout', async () => {
    const { save, place, run, addScene, stored, handoutId } = await setup();
    const prefab = await save();
    await run({ type: 'handout.delete', id: handoutId! });
    const target = await addScene('Turm');
    await place(prefab.id, target);
    expect(stored<Pin>(target, 'pins')[0]!.handoutId).toBeNull();
  });

  it('Hebel bleibt mit der Tür verbunden, Reiter mit dem Reittier', async () => {
    const { save, place, run, put, addScene, stored, token, sceneId } = await setup();
    const prop: SceneProp = {
      ...{ id: 'o1', name: 'Hebel', x: 150, y: 150, w: 50, h: 50, angle: 0, assetId: 'fehlt' },
      ...{ altId: null, swapped: false, visible: true, locked: false },
      lever: [{ kind: 'door', id: 'd1' }],
    };
    const asset = 'bild1';
    srv.db
      .prepare(
        `INSERT INTO assets (id, adventure_id, kind, name, mime, file, created_at)
         SELECT ?, adventure_id, 'image', 'Hebel', 'image/webp', 'x', 0 FROM scenes WHERE id = ?`,
      )
      .run(asset, sceneId);
    put(sceneId, { props: [{ ...prop, assetId: asset }] });
    const horse = await token('Pferd', 225, { size: 2 });
    const rider = await token('Ritter', 225);
    await run({ type: 'token.mount', ids: [rider.id], carrierId: horse.id });
    const prefab = await save({ tokenIds: [rider.id, horse.id], propIds: ['o1'] });
    const target = await addScene('Turm');
    const res = await place(prefab.id, target);
    expect(stored<SceneProp>(target, 'props')[0]!.lever).toEqual([
      { kind: 'door', id: stored<Door>(target, 'doors')[0]!.id },
    ]);
    const placed = itemsOf<Token>(res.gm, 'token');
    const mount = placed.find((t) => t.name.startsWith('Pferd'))!;
    expect(mount.id).not.toBe(horse.id);
    expect(placed.find((t) => t.name.startsWith('Ritter'))!.carrier).toBe(mount.id);

    // Ohne Reittier im Baustein steht der Reiter allein.
    const alone = await save({ tokenIds: [rider.id] });
    const [solo] = itemsOf<Token>((await place(alone.id, target)).gm, 'token');
    expect(solo!.carrier ?? null).toBeNull();
  });

  it('setzt ganz oder gar nicht, wenn für die Beute kein Platz ist', async () => {
    const { save, place, addScene, put, stored } = await setup();
    const prefab = await save();
    const target = await addScene('Turm');
    put(target, { loot: Array.from({ length: 100 }, (_, i) => ({ ...PILE, id: `x${i}` })) });
    expect(codeOf((await place(prefab.id, target)).gm)).toBe('tooManyLoot');
    expect(stored(target, 'walls')).toEqual([]);
  });

  it('Rückgängig nimmt auch die Beute mit und verdoppelt Genommenes nicht', async () => {
    const { save, place, run, addScene, stored } = await setup();
    const prefab = await save();
    const target = await addScene('Turm');
    await place(prefab.id, target);
    const pile = stored<LootPile>(target, 'loot')[0]!;
    await run({ type: 'loot.set', sceneId: target, id: pile.id, state: 'open' });
    await run({
      ...{ type: 'loot.take', sceneId: target, id: pile.id, to: 'party' },
      what: { kind: 'all' },
    });
    await run({ type: 'history.undo' });
    expect(stored(target, 'loot')).toEqual([]);
    expect(stored(target, 'walls')).toEqual([]);
    await run({ type: 'history.redo' });
    expect(stored<LootPile>(target, 'loot')).toMatchObject([{ id: pile.id, coins: 0, items: [] }]);
    expect(stored(target, 'walls')).toHaveLength(3);
  });

  it('Baustein nur aus Beute lässt sich zurücknehmen, eigene Beute bleibt', async () => {
    const { save, place, run, sceneId, stored } = await setup();
    const prefab = await save({ walls: [], doorIds: [], pinIds: [] });
    await place(prefab.id, sceneId);
    expect(stored(sceneId, 'loot')).toHaveLength(2);
    const undone = await run({ type: 'history.undo' });
    expect(itemsOf<Scene>(undone.gm, 'scene')[0]!.loot.map((p) => p.id)).toEqual(['l1']);
  });
});

describe('Baustein drehen', () => {
  it('dreht Wände, Türen und Beute um die Setzstelle', async () => {
    const { save, place, addScene, stored } = await setup();
    const prefab = await save();
    const target = await addScene('Turm');
    // 80 Grad rastet auf dem Quadratraster bei 90 ein.
    await place(prefab.id, target, 80);
    expect(stored<Wall>(target, 'walls')).toEqual([
      [550, 400, 550, 600],
      [550, 600, 450, 600],
      [450, 400, 450, 600, 1.5],
    ]);
    expect(stored<Door>(target, 'doors')[0]).toMatchObject({ x1: 550, y1: 400, x2: 450, y2: 400 });
    // 125/125 lag 1,5 Felder links und 0,5 über der Mitte.
    expect(stored<LootPile>(target, 'loot')[0]).toMatchObject({ x: 525, y: 425 });
  });

  it('dreht Objekte mit und macht aus schrägen Rechtecken Linienzüge', () => {
    const rect = { kind: 'rect', points: [0, 0, 2, 1], color: '#ffffff', width: 2, text: '' };
    const data = prefabDataSchema.parse({
      box: { x: 0, y: 0, w: 2, h: 1 },
      ...{ sheets: [], tokens: [], regions: [] },
      drawings: [{ ...rect, gmOnly: false }],
      props: [
        {
          ...{ id: 'o', name: '', x: 1, y: 0, w: 2, h: 1, angle: 300, assetId: 'a', altId: null },
          ...{ swapped: false, visible: true, locked: false },
        },
      ],
    });
    const quarter = turnPrefab(data, 90);
    expect(quarter.box).toEqual({ x: -1, y: 0, w: 1, h: 2 });
    expect(quarter.drawings[0]).toMatchObject({ kind: 'rect', points: [0, 0, -1, 2] });
    expect(quarter.props[0]).toMatchObject({ x: 0, y: 1, w: 2, h: 1, angle: 30 });
    const hex = turnPrefab(data, 60);
    expect(hex.drawings[0]!.kind).toBe('free');
    expect(hex.drawings[0]!.points).toHaveLength(10);
    expect(turnPrefab(data, 0)).toBe(data);
  });
});

describe('Baustein in ein anderes Abenteuer übernehmen', () => {
  const urlOf = (id: string, prefab = '') => `/api/adventures/${id}/library-prefabs${prefab}`;

  it('nimmt Bilder und eigene Vorlage mit, Handouts nicht, und kopiert Bilder nur einmal', async () => {
    const { gm, adv, g, run, save, token, connect, addScene, place } = await setup();
    const image = (await gm.post(`/api/adventures/${adv.id}/portraits/skeleton`)).json.asset
      .id as string;
    const field = { key: 'x_technik', label: 'Technik', type: 'number' };
    await run({
      type: 'sheetTemplate.save',
      id: null,
      draft: { name: 'Eigene', sections: [{ title: 'Werte', fields: [field] }] },
    } as ClientMessage);
    const templates = (id: string) =>
      JSON.parse(
        (
          srv.db.prepare('SELECT sheet_templates AS v FROM adventures WHERE id = ?').get(id) as {
            v: string;
          }
        ).v,
      ) as { id: string; name: string }[];
    const [own] = templates(adv.id);
    const made = await run({
      ...{ type: 'character.create', name: 'Knochen', templateId: own!.id, ownerPlayerId: null },
    } as ClientMessage);
    const sheet = itemsOf<Character>(made.gm, 'character')[0]!;
    const bones = await token('Knochen', 175, { assetId: image });
    await run({ type: 'token.update', id: bones.id, characterId: sheet.id });
    const prefab = await save({ tokenIds: [bones.id] });

    const other = await createAdventure(gm);
    const o = await connect(other.id);
    const list = (await gm.get(urlOf(other.id))).json.prefabs as LibraryPrefab[];
    expect(list).toMatchObject([{ id: prefab.id, name: 'Kammer', adventureId: adv.id, walls: 3 }]);
    expect((await gm.get(urlOf(adv.id))).json.prefabs).toEqual([]);

    const from = o.messages.length;
    for (let i = 0; i < 2; i++)
      expect((await gm.post(urlOf(other.id, `/${prefab.id}`))).status).toBe(200);
    const got = await o.settle(from, 30);
    const taken = itemsOf<Prefab>(got, 'prefab');
    expect(taken).toHaveLength(2);
    expect(taken[0]!.id).not.toBe(prefab.id);
    const assets = srv.db.prepare('SELECT id FROM assets WHERE adventure_id = ?').all(other.id) as {
      id: string;
    }[];
    expect(assets).toHaveLength(1);
    expect(assets[0]!.id).not.toBe(image);
    expect(templates(other.id).map((t) => t.name)).toEqual(['Eigene']);

    const target = await addScene('Gruft', o);
    const res = await place(taken[0]!.id, target, 0, o);
    expect(itemsOf<Token>(res.gm, 'token')[0]!.assetId).toBe(assets[0]!.id);
    expect(itemsOf<Character>(res.gm, 'character')[0]!.templateId).toBe(templates(other.id)[0]!.id);
    expect(itemsOf<Scene>(res.gm, 'scene').at(-1)!.pins[0]!.handoutId).toBeNull();
    // Das Original bleibt unberührt.
    expect(g.state.adventure!.id).toBe(adv.id);
  });

  it('nur für die eigene Spielleitung, nicht über fremde Konten', async () => {
    const { gm, adv, alex, save } = await setup();
    const prefab = await save();
    const other = await createAdventure(gm);
    expect((await alex.get(urlOf(adv.id))).status).toBe(401);
    expect((await alex.post(urlOf(adv.id, `/${prefab.id}`))).status).toBe(401);
    expect((await gm.post(urlOf(other.id, '/gibtsnicht'))).status).toBe(404);
    // Quelle gehört einem anderen Konto.
    srv.db
      .prepare(
        "INSERT INTO gm_users (id, name, pass_hash, created_at) VALUES ('fremd', 'Fremd', 'x', 0)",
      )
      .run();
    srv.db.prepare("UPDATE adventures SET gm_id = 'fremd' WHERE id = ?").run(adv.id);
    expect((await gm.get(urlOf(other.id))).json.prefabs).toEqual([]);
    expect((await gm.post(urlOf(other.id, `/${prefab.id}`))).status).toBe(404);
  });

  it('Kopie des Abenteuers behält verknüpfte Handouts und liest alte Bausteine', async () => {
    const { adv, save, handoutId } = await setup();
    await save();
    const old = { box: { x: 0, y: 0, w: 1, h: 1 }, sheets: [], tokens: [], drawings: [] };
    srv.db
      .prepare("INSERT INTO prefabs (id, adventure_id, name, data) VALUES ('alt', ?, 'Alt', ?)")
      .run(adv.id, JSON.stringify({ ...old, regions: [] }));
    const { gm_id } = srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string };
    const copyId = await copyAdventure(srv.db, srv.dataDir, {
      ...{ sourceId: adv.id, gmId: gm_id, name: 'Kopie', inviteToken: 'kopie-token' },
    });
    const rows = srv.db
      .prepare('SELECT data FROM prefabs WHERE adventure_id = ? ORDER BY rowid')
      .all(copyId) as { data: string }[];
    const handout = srv.db
      .prepare('SELECT id FROM handouts WHERE adventure_id = ?')
      .get(copyId) as { id: string };
    expect(handout.id).not.toBe(handoutId);
    expect(JSON.parse(rows[0]!.data).pins[0].handoutId).toBe(handout.id);
    expect(JSON.parse(rows[1]!.data).walls).toEqual([]);
  });
});
