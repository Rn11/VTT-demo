import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, Prefab, PropPatch, Scene, ServerMessage } from '@vtt/shared';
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
const lastProps = (messages: ServerMessage[]) => itemsOf<Scene>(messages, 'scene').at(-1)?.props;
const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const upload = async (width: number, height: number): Promise<string> => {
    const png = await sharp({ create: { width, height, channels: 3, background: '#a52' } })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'bild.png');
    return (await gm.request('POST', `/api/adventures/${adv.id}/assets`, form)).json.asset.id;
  };
  const [shut, opened] = [await upload(40, 20), await upload(40, 20)];
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
  const made = await g.act({ type: 'scene.create', name: 'Halle' }, isScene);
  const sceneId = itemsOf<Scene>([made], 'scene')[0]!.id;
  await g.act({ type: 'scene.update', id: sceneId, gridSize: 50 }, isScene);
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
  const add = async (x = 200, y = 200) =>
    lastProps((await run({ type: 'prop.add', sceneId, assetId: shut, x, y })).gm)!.at(-1)!;
  const update = (id: string, patch: PropPatch) => run({ type: 'prop.update', sceneId, id, patch });
  return { gm, adv, alex, g, a, sceneId, shut, opened, run, add, update };
}

describe('Objekte auf der Karte', () => {
  it('legt ab, wechselt das Bild und verrät Spielern weder Name noch zweites Bild', async () => {
    const { add, update, shut, opened } = await setup();
    const prop = await add();
    expect(prop).toMatchObject({ x: 200, y: 200, w: 100, h: 50, assetId: shut, visible: true });
    const named = await update(prop.id, { name: 'Falsche Truhe', altId: opened, angle: 90 });
    expect(lastProps(named.gm)![0]).toMatchObject({ name: 'Falsche Truhe', altId: opened });
    expect(lastProps(named.player)![0]).toMatchObject({ name: '', altId: null, angle: 90 });
    expect(JSON.stringify(named.player)).not.toContain(opened);
    const swapped = await update(prop.id, { swapped: true });
    expect(lastProps(swapped.player)![0]).toMatchObject({ assetId: opened, swapped: false });
    // Ohne zweites Bild gibt es nichts zu wechseln.
    const single = await update(prop.id, { altId: null });
    expect(lastProps(single.gm)![0]!.swapped).toBe(false);
  });

  it('legt auf Wunsch gleich verborgen ab', async () => {
    const { run, sceneId, shut } = await setup();
    const at = { sceneId, assetId: shut, x: 100, y: 100 };
    const r = await run({ type: 'prop.add', ...at, visible: false });
    expect(lastProps(r.gm)).toMatchObject([{ visible: false }]);
    expect(JSON.stringify(r.player)).not.toContain(shut);
  });

  it('behält Verborgenes bei der SL, auch beim Verbinden', async () => {
    const { add, update, adv, alex } = await setup();
    const prop = await add();
    const hidden = await update(prop.id, { visible: false });
    expect(lastProps(hidden.gm)).toHaveLength(1);
    expect(lastProps(hidden.player)).toEqual([]);
    const late = await Client.connect(srv.base, adv.id, alex);
    open.push(late);
    expect(late.state.scenes[0]!.props).toEqual([]);
  });

  it('zeigt Objekte im Nebel erst, wenn ein Teil aufgedeckt ist', async () => {
    const { add, run, sceneId } = await setup();
    await add();
    const fogged = await run({ type: 'fog.update', sceneId, enabled: true, reset: 'hide' });
    expect(lastProps(fogged.player)).toEqual([]);
    const shown = await run({
      type: 'fog.update',
      sceneId,
      add: { op: 'reveal', points: [220, 150, 400, 150, 400, 400, 220, 400] },
    } as ClientMessage);
    expect(lastProps(shown.player)).toHaveLength(1);
  });

  it('zeigt im Dunkeln nur, was eine eigene Figur sieht, und zieht beim Bewegen nach', async () => {
    const { add, run, a, sceneId } = await setup();
    await add(1000, 200);
    const made = await run({
      type: 'token.create',
      sceneId,
      name: 'Held',
      assetId: null,
      color: '#aa3333',
      x: 125,
      y: 200,
      size: 1,
      hidden: false,
      ownerPlayerId: a.state.me.playerId,
    });
    const { id } = itemsOf<{ id: string }>(made.gm, 'token')[0]!;
    await run({ type: 'token.update', id, light: 3 });
    const dark = await run({ type: 'scene.update', id: sceneId, darkness: 1 });
    expect(lastProps(dark.player)).toEqual([]);
    const near = await run({ type: 'token.move', id, x: 925, y: 200 });
    expect(lastProps(near.player)).toHaveLength(1);
    // Wand dazwischen: auch in Tastweite nicht zu sehen.
    srv.db
      .prepare('UPDATE scenes SET walls = ? WHERE id = ?')
      .run(JSON.stringify([[945, 0, 945, 1000]]), sceneId);
    const behind = await run({ type: 'token.move', id, x: 920, y: 200 });
    expect(lastProps(behind.player)).toEqual([]);
  });

  it('dupliziert, stapelt um, löscht und nimmt zurück', async () => {
    const { add, run, update, sceneId } = await setup();
    const prop = await add();
    await update(prop.id, { locked: true });
    const [first, copy] = lastProps((await run({ type: 'prop.copy', sceneId, id: prop.id })).gm)!;
    expect(copy).toMatchObject({ x: 250, y: 250, locked: false });
    const ordered = await run({ type: 'prop.order', sceneId, id: first!.id, to: 'front' });
    expect(lastProps(ordered.gm)!.map((p) => p.id)).toEqual([copy!.id, first!.id]);
    const removed = await run({ type: 'prop.remove', sceneId, id: copy!.id });
    expect(lastProps(removed.gm)).toHaveLength(1);
    expect(lastProps((await run({ type: 'history.undo' })).gm)).toHaveLength(2);
  });

  it('lehnt Spieler, fremde Dateien und volle Szenen ab', async () => {
    const { add, a, run, update, sceneId, shut } = await setup();
    const prop = await add();
    const denied = await a.act(
      { type: 'prop.update', sceneId, id: prop.id, patch: { swapped: true } },
      (m) => m.type === 'error',
    );
    expect(denied).toMatchObject({ code: 'forbidden' });
    expect(codeOf((await update(prop.id, { altId: 'fremd' })).gm)).toBe('notFound');
    const many = Array.from({ length: 200 }, (_, i) => ({ ...prop, id: `p${i}` }));
    srv.db.prepare('UPDATE scenes SET props = ? WHERE id = ?').run(JSON.stringify(many), sceneId);
    const full = await run({ type: 'prop.add', sceneId, assetId: shut, x: 1, y: 1 });
    expect(codeOf(full.gm)).toBe('tooManyProps');
  });

  it('räumt gelöschte Bilder auf, auch nach Rückgängig', async () => {
    const { add, update, run, gm, adv, g, sceneId, shut, opened } = await setup();
    const prop = await add();
    await update(prop.id, { altId: opened });
    await run({ type: 'prop.remove', sceneId, id: prop.id });
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${shut}`);
    await g.settle(g.messages.length);
    const undone = await run({ type: 'history.undo' });
    expect(lastProps(undone.gm)).toMatchObject([{ assetId: opened, altId: null }]);
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${opened}`);
    const row = srv.db.prepare('SELECT props FROM scenes WHERE id = ?').get(sceneId);
    expect(row).toMatchObject({ props: '[]' });
  });

  it('geht mit Szenenkopie, Baustein, Export und Abenteuerkopie mit', async () => {
    const { add, update, run, adv, sceneId, opened } = await setup();
    const prop = await add();
    await update(prop.id, { altId: opened, name: 'Truhe' });
    const twin = await run({ type: 'scene.copy', id: sceneId, name: 'Halle 2', npcs: false });
    const [copied] = lastProps(twin.gm)!;
    expect(copied).toMatchObject({ name: 'Truhe', altId: opened });
    expect(copied!.id).not.toBe(prop.id);
    expect(twin.player).toEqual([]);

    const saved = await run({
      type: 'prefab.create',
      walls: [],
      doorIds: [],
      pinIds: [],
      lootIds: [],
      sceneId,
      name: 'Möbel',
      tokenIds: [],
      drawingIds: [],
      regionIds: [],
      propIds: [prop.id],
      lightIds: [],
    });
    const prefab = itemsOf<Prefab>(saved.gm, 'prefab')[0]!;
    expect(prefab).toMatchObject({ props: 1, box: { w: 2, h: 1 } });
    await run({ type: 'scene.update', id: sceneId, gridSize: 100 });
    const placed = await run({ type: 'prefab.place', id: prefab.id, sceneId, x: 600, y: 600 });
    expect(lastProps(placed.gm)!.at(-1)).toMatchObject({ w: 200, h: 100, name: 'Truhe' });

    const { gm_id } = srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string };
    const copyId = await copyAdventure(srv.db, srv.dataDir, {
      sourceId: adv.id,
      gmId: gm_id,
      name: 'Kopie',
      inviteToken: 'kopie-token',
    });
    const copy = adventureJson(srv.db, copyId)!;
    const props = copy.scenes[0]!.props!;
    expect(props).toHaveLength(2);
    const files = (
      srv.db.prepare('SELECT id FROM assets WHERE adventure_id = ?').all(copyId) as { id: string }[]
    ).map((r) => r.id);
    for (const p of [...props, ...copy.prefabs![0]!.data.props])
      expect(files).toEqual(expect.arrayContaining([p.assetId, p.altId]));
  });
});
