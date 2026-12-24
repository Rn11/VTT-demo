import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LIGHT_PRESETS,
  PROPS_MAX,
  type ClientMessage,
  type HistoryState,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { getOne, toScene, toToken } from '../src/repo';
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

const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];
const lastScene = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'upsert' && m.kind === 'scene' ? [m.item as Scene] : [])).at(-1);

/** Halle mit Ork, Truhe (Hebel am Licht) und Fackel. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#a52' } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'truhe.png');
  const assetId: string = (await gm.request('POST', `/api/adventures/${adv.id}/assets`, form)).json
    .asset.id;
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const makeScene = async (name: string) =>
    lastScene([
      await g.act({ type: 'scene.create', name }, (m) => m.type === 'upsert' && m.kind === 'scene'),
    ])!.id;
  const sceneId = await makeScene('Halle');
  g.send({ type: 'scene.activate', id: sceneId });
  g.send({ type: 'fog.update', sceneId, enabled: false });
  await g.settle(0);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const run = async (msg: ClientMessage, from: Client = g) => {
    const since = [g.messages.length, a.messages.length] as const;
    from.send(msg);
    await from.settle(from === g ? since[0] : since[1]);
    await (from === g ? a : g).settle(from === g ? since[1] : since[0]);
    return { gm: g.messages.slice(since[0]), player: a.messages.slice(since[1]) };
  };
  const token = {
    type: 'token.create',
    assetId: null,
    color: '#aa3333',
    size: 1,
    hidden: false,
    ownerPlayerId: null,
  } as const;
  await run({ ...token, sceneId, name: 'Ork', x: 100, y: 100 });
  await run({ type: 'prop.add', sceneId, assetId, x: 200, y: 100 });
  await run({ type: 'light.add', sceneId, x: 300, y: 100, look: LIGHT_PRESETS.torch });
  const scene = (id = sceneId) => getOne(srv.db, 'scenes', toScene, id, adv.id)!;
  const tokens = (): Token[] =>
    (srv.db.prepare('SELECT id FROM tokens ORDER BY name').all() as { id: string }[]).map((r) =>
      getOne(srv.db, 'tokens', toToken, r.id, adv.id)!,
    );
  const [prop, light, ork] = [scene().props[0]!, scene().lights[0]!, tokens()[0]!];
  await run({
    type: 'prop.update',
    sceneId,
    id: prop.id,
    patch: { lever: [{ kind: 'light', id: light.id }] },
  });
  const undoCount = () =>
    (g.messages.findLast((m) => m.type === 'history') as unknown as HistoryState).undo;
  const all = { sceneId, tokens: [ork.id], props: [prop.id], lights: [light.id] };
  const xs = () => [tokens()[0]?.x, scene().props[0]?.x, scene().lights[0]?.x];
  return {
    gm,
    adv,
    a,
    run,
    scene,
    tokens,
    makeScene,
    prop,
    light,
    ork,
    undoCount,
    all,
    xs,
    sceneId,
  };
}

describe('Mehreres auf einmal', () => {
  it('zieht Figur, Objekt und Licht gemeinsam als einen Schritt', async () => {
    const { run, all, prop, light, ork, xs, undoCount } = await setup();
    const before = undoCount();
    const moved = await run({
      type: 'mapGroup.move',
      sceneId: all.sceneId,
      tokens: [{ id: ork.id, x: 150, y: 100 }],
      props: [{ id: prop.id, x: 250.4, y: 100 }],
      lights: [
        { id: light.id, x: 350, y: 100 },
        { id: 'gibtsnicht', x: 1, y: 1 },
      ],
    });
    expect(xs()).toEqual([150, 250, 350]);
    expect(lastScene(moved.player)!.props[0]!.x).toBe(250);
    expect(undoCount()).toBe(before + 1);
    await run({ type: 'history.undo' });
    expect(xs()).toEqual([100, 200, 300]);
  });

  it('versteckt, sperrt und schaltet Lichter; Spieler sehen Verstecktes nicht', async () => {
    const { run, all, scene, tokens, undoCount } = await setup();
    const before = undoCount();
    const hidden = await run({
      type: 'mapGroup.update',
      ...all,
      patch: { hidden: true, locked: true, on: false },
    });
    expect(tokens()[0]).toMatchObject({ hidden: true, locked: true });
    expect(scene().props[0]).toMatchObject({ visible: false, locked: true });
    expect(scene().lights[0]).toMatchObject({ on: false });
    expect(lastScene(hidden.player)).toMatchObject({ props: [], lights: [] });
    expect(undoCount()).toBe(before + 1);
    await run({ type: 'history.undo' });
    expect(tokens()[0]).toMatchObject({ hidden: false, locked: false });
    expect(scene().props[0]!.visible).toBe(true);
    // Verstecken allein lässt Lichter brennen.
    await run({ type: 'mapGroup.update', ...all, patch: { hidden: true } });
    expect(scene().lights[0]!.on).toBe(true);
  });

  it('löscht alles zusammen und holt es mit einem Schritt zurück', async () => {
    const { run, all, scene, tokens, undoCount } = await setup();
    const before = undoCount();
    await run({ type: 'mapGroup.delete', ...all });
    expect([tokens(), scene().props, scene().lights]).toEqual([[], [], []]);
    expect(undoCount()).toBe(before + 1);
    await run({ type: 'history.undo' });
    expect([tokens(), scene().props, scene().lights].map((x) => x.length)).toEqual([1, 1, 1]);
  });

  it('kopiert auf dieselbe Szene: der Hebel der Kopie schaltet das kopierte Licht', async () => {
    const { run, all, prop, light, ork, scene, tokens, sceneId, undoCount } = await setup();
    const before = undoCount();
    await run({ type: 'mapGroup.update', ...all, patch: { locked: true } });
    const at = (id: string) => [{ id, x: 500, y: 500 }];
    const copy = { type: 'mapGroup.paste', from: sceneId } as const;
    await run({
      ...copy,
      sceneId,
      tokens: at(ork.id),
      props: at(prop.id),
      lights: at(light.id),
    });
    expect(tokens().map((t) => t.name)).toEqual(['Ork', 'Ork 2']);
    const [, chest] = scene().props;
    const [, torch] = scene().lights;
    expect(chest).toMatchObject({ x: 500, locked: false });
    expect(chest!.lever).toEqual([{ kind: 'light', id: torch!.id }]);
    expect(torch!.id).not.toBe(light.id);
    expect(undoCount()).toBe(before + 2);
    // Ohne das Licht kopiert hängt die Kopie am selben Licht.
    await run({ ...copy, sceneId, tokens: [], props: at(prop.id), lights: [] });
    expect(scene().props[2]!.lever).toEqual([{ kind: 'light', id: light.id }]);
  });

  it('kopiert auf eine andere Szene ohne Verweise ins Leere', async () => {
    const { run, prop, light, scene, makeScene, sceneId } = await setup();
    const row = scene();
    srv.db
      .prepare('UPDATE scenes SET lights = ? WHERE id = ?')
      .run(JSON.stringify([{ ...row.lights[0]!, built: { x: 1, y: 1 } }]), sceneId);
    const cellar = await makeScene('Keller');
    const spot = (id: string) => [{ id, x: 10, y: 10 }];
    const base = { type: 'mapGroup.paste' as const, sceneId: cellar, from: sceneId, tokens: [] };
    await run({ ...base, props: spot(prop.id), lights: [] });
    expect(scene(cellar).props[0]!.lever).toEqual([]);
    await run({ ...base, props: [], lights: spot(light.id) });
    expect(scene(cellar).lights[0]).not.toHaveProperty('built');
    const gone = await run({ ...base, props: spot('weg'), lights: [] });
    expect(codeOf(gone.gm)).toBe('nothingToPaste');
  });

  it('volle Karte: es kommt gar nichts, auch keine Figur', async () => {
    const { run, prop, ork, scene, tokens, sceneId } = await setup();
    const full = Array.from({ length: PROPS_MAX }, (_, i) => ({ ...prop, id: `p${i}` }));
    srv.db.prepare('UPDATE scenes SET props = ? WHERE id = ?').run(JSON.stringify(full), sceneId);
    const res = await run({
      type: 'mapGroup.paste',
      sceneId,
      from: sceneId,
      tokens: [{ id: ork.id, x: 5, y: 5 }],
      props: [{ id: 'p0', x: 5, y: 5 }],
      lights: [],
    });
    expect(codeOf(res.gm)).toBe('tooManyProps');
    expect(tokens()).toHaveLength(1);
    expect(scene().props).toHaveLength(PROPS_MAX);
  });

  it('lässt Figuren anderer Szenen in Ruhe', async () => {
    const { run, all, tokens, makeScene } = await setup();
    const cellar = await makeScene('Keller');
    await run({ type: 'mapGroup.delete', ...all, sceneId: cellar });
    await run({ type: 'mapGroup.update', ...all, sceneId: cellar, patch: { hidden: true } });
    expect(tokens()).toHaveLength(1);
    expect(tokens()[0]!.hidden).toBe(false);
  });

  it('Spieler dürfen nichts davon', async () => {
    const { run, a, all, xs } = await setup();
    const spots = { tokens: [], props: [], lights: [] };
    const tries: ClientMessage[] = [
      { type: 'mapGroup.move', sceneId: all.sceneId, ...spots },
      { type: 'mapGroup.update', ...all, patch: { hidden: false } },
      { type: 'mapGroup.delete', ...all },
      { type: 'mapGroup.paste', sceneId: all.sceneId, from: all.sceneId, ...spots },
    ];
    for (const msg of tries) expect(codeOf((await run(msg, a)).player)).toBe('forbidden');
    expect(xs()).toEqual([100, 200, 300]);
  });
});
