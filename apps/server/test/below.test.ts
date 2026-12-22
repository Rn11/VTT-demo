import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  newRegionInput,
  type Below,
  type ClientMessage,
  type Region,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const belowOf = (m: ServerMessage): Below | null => (m.type === 'below' ? m.below : null);
const names = (b: Below | null | undefined) => (b?.tokens ?? []).map((t) => t.name).sort();
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

/** Untere Karte: links rot, rechts grün. */
async function upload(gm: Agent, advId: string): Promise<string> {
  const half = await sharp({
    create: { width: 500, height: 800, channels: 3, background: '#ff0000' },
  })
    .png()
    .toBuffer();
  const png = await sharp({
    create: { width: 1000, height: 800, channels: 3, background: '#00ff00' },
  })
    .composite([{ input: half, left: 0, top: 0 }])
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'unten.png');
  const res = await gm.post(`/api/adventures/${advId}/assets`, form);
  expect(res.status).toBe(200);
  return (res.json as { asset: { id: string } }).asset.id;
}

/** SL + Alex im Obergeschoss (aktiv) mit Öffnung 400–600 × 300–500; darunter das Erdgeschoss. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const mapId = await upload(gm, adv.id);
  const og = sceneOf(await g.act({ type: 'scene.create', name: 'Oben' }, (m) => !!sceneOf(m)))!.id;
  const eg = sceneOf(
    await g.act(
      { type: 'floor.add', sceneId: og, where: 'below', name: 'Unten' },
      (m) => sceneOf(m)?.name === 'Unten',
    ),
  )!.id;
  const update = (id: string, patch: object) =>
    g.act({ type: 'scene.update', id, ...patch } as ClientMessage, (m) => sceneOf(m)?.id === id);
  await update(eg, { mapAssetId: mapId });
  await update(og, { mapAssetId: mapId });
  const makeToken = async (over: Partial<Extract<ClientMessage, { type: 'token.create' }>>) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: eg,
          name: 'Ork',
          assetId: null,
          color: '#aa3333',
          x: 500,
          y: 400,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (m) => tokOf(m)?.name === (over.name ?? 'Ork'),
      ),
    )!;
  const ada = await makeToken({
    name: 'Ada',
    sceneId: og,
    x: 300,
    y: 400,
    ownerPlayerId: a.state.me.playerId,
  });
  const hole = async (patch: Partial<Region> = {}) =>
    sceneOf(
      await g.act(
        {
          type: 'region.save',
          sceneId: og,
          region: {
            ...newRegionInput(rect(400, 300, 600, 500), 'Loch'),
            effect: 'opening',
            ...patch,
          },
        },
        (m) => sceneOf(m)?.id === og && sceneOf(m)!.regions.length > 0,
      ),
    )!.regions.at(-1)!;
  const image = async (who: Agent) => {
    const { raw: res } = await who.get(`/api/scenes/${og}/below?v=x`);
    if (res.status !== 200) return res.status;
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => {
      const i = 4 * (Math.floor(y * info.height) * info.width + Math.floor(x * info.width));
      return [...data.subarray(i, i + 4)];
    };
    return { info, px };
  };
  return { g, a, gm, alex, adv, og, eg, ada, makeToken, hole, update, image };
}

const near = (px: number[], want: number[]) =>
  px.forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThan(25));

describe('Blick durch Öffnungen im Boden', () => {
  it('zeigt dem Spieler nur Figuren in der Öffnung, laufend und im Gesamtzustand', async () => {
    const { g, a, alex, adv, hole, makeToken } = await setup();
    const ork = await makeToken({});
    await makeToken({ name: 'Fern', x: 100, y: 100 });
    await makeToken({ name: 'Versteckt', hidden: true });
    const first = a.next((m) => !!belowOf(m));
    await hole();
    const below = belowOf(await first)!;
    expect(names(below)).toEqual(['Ork']);
    expect(below.map!.rect).toEqual({ x: 400, y: 300, w: 200, h: 200 });
    // Verrät nichts über die Figur hinaus (keine LP, Sinne, Szene).
    expect(Object.keys(below.tokens[0]!).sort()).toEqual(
      [
        'assetId',
        'color',
        'hidden',
        'id',
        'name',
        'ownerPlayerId',
        'size',
        'stance',
        'x',
        'y',
      ].sort(),
    );
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(names(again.state.below)).toEqual(['Ork']);
    // Figuren unten kommen nie als gewöhnliche Figuren an.
    expect(again.state.tokens.map((t) => t.name)).toEqual(['Ada']);

    const gone = a.next((m) => m.type === 'below');
    g.send({ type: 'token.move', id: ork.id, x: 100, y: 700 });
    expect(names(belowOf(await gone))).toEqual([]);
  });

  it('gibt durch verborgene Öffnungen und ohne Öffnung nichts frei', async () => {
    const { a, alex, gm, hole, makeToken, image } = await setup();
    await makeToken({});
    expect(await image(alex)).toBe(404);
    await hole({ visible: false });
    expect(await image(alex)).toBe(404);
    expect(a.messages.filter((m) => belowOf(m))).toEqual([]);
    // Die SL sieht auch durch verborgene.
    expect(await image(gm)).toMatchObject({ info: { width: 200, height: 200 } });
  });

  it('schneidet das Bild auf die Öffnung zu; außerhalb bleibt auch die Farbe leer', async () => {
    const { alex, image, hole } = await setup();
    // Dreieck: rechte untere Hälfte des Ausschnitts liegt außerhalb.
    await hole({ points: [400, 300, 600, 300, 400, 500] });
    const img = await image(alex);
    if (typeof img === 'number') throw new Error(`Status ${img}`);
    expect([img.info.width, img.info.height]).toEqual([200, 200]);
    near(img.px(0.2, 0.2), [255, 0, 0, 255]);
    near(img.px(0.75, 0.1), [0, 255, 0, 255]);
    near(img.px(0.9, 0.9), [0, 0, 0, 0]);
  });

  it('Nebel unten schwärzt, Nebel oben verschließt die Öffnung', async () => {
    const { g, a, alex, og, eg, hole, makeToken, image } = await setup();
    await makeToken({});
    const shown = a.next((m) => names(belowOf(m)).includes('Ork'));
    await hole();
    await shown;
    const fogged = a.next((m) => m.type === 'below');
    g.send({ type: 'fog.update', sceneId: eg, enabled: true });
    expect(names(belowOf(await fogged))).toEqual([]);
    const black = await image(alex);
    if (typeof black === 'number') throw new Error(`Status ${black}`);
    near(black.px(0.5, 0.5), [0, 0, 0, 255]);

    const closed = a.next((m) => m.type === 'below');
    g.send({ type: 'fog.update', sceneId: og, enabled: true });
    await closed;
    const none = await image(alex);
    if (typeof none === 'number') throw new Error(`Status ${none}`);
    near(none.px(0.5, 0.5), [0, 0, 0, 0]);
  });

  it('unten im Dunkeln sieht man nur, was dort beleuchtet ist', async () => {
    const { g, a, alex, eg, hole, makeToken, update, image } = await setup();
    const ork = await makeToken({});
    await update(eg, { darkness: 1 });
    await hole();
    const dark = await image(alex);
    if (typeof dark === 'number') throw new Error(`Status ${dark}`);
    near(dark.px(0.5, 0.5), [0, 0, 0, 255]);
    expect(names(a.messages.map(belowOf).findLast((b) => b))).toEqual([]);

    const lit = a.next((m) => names(belowOf(m)).includes('Ork'));
    g.send({ type: 'token.update', id: ork.id, light: 4 });
    await lit;
    const bright = await image(alex);
    if (typeof bright === 'number') throw new Error(`Status ${bright}`);
    near(bright.px(0.2, 0.5), [255, 0, 0, 255]);
  });

  it('oben im Dunkeln versperrt eine Wand den Blick zur Öffnung, darüber fliegen hilft', async () => {
    const { g, a, alex, og, ada, hole, makeToken, update, image } = await setup();
    await makeToken({});
    await hole();
    await update(og, { darkness: 1 });
    const blocked = a.next((m) => !!belowOf(m) && names(belowOf(m)).length === 0);
    g.send({ type: 'walls.update', sceneId: og, add: [350, 0, 350, 800], top: 2 });
    await blocked;
    const img = await image(alex);
    if (typeof img === 'number') throw new Error(`Status ${img}`);
    near(img.px(0.5, 0.5), [0, 0, 0, 0]);

    const over = a.next((m) => names(belowOf(m)).includes('Ork'));
    a.send({ type: 'token.elevate', id: ada.id, elevation: 2 });
    await over;
  });

  it('verrät weder Licht im Nebel noch Änderungen abseits der Öffnung', async () => {
    const { g, a, eg, hole, makeToken, update } = await setup();
    await makeToken({});
    const torch = await makeToken({ name: 'Wache', x: 300, y: 400 });
    await update(eg, { darkness: 1 });
    await g.act(
      {
        type: 'fog.update',
        sceneId: eg,
        enabled: true,
        add: { op: 'reveal', points: rect(400, 300, 600, 500) },
      },
      (m) => sceneOf(m)?.id === eg,
    );
    const first = a.next((m) => !!belowOf(m));
    await hole();
    const before = belowOf(await first)!;
    expect(names(before)).toEqual([]);
    await g.act({ type: 'token.update', id: torch.id, light: 6 }, (m) => tokOf(m)?.light === 6);
    await g.act(
      { type: 'fog.update', sceneId: eg, add: { op: 'reveal', points: rect(900, 700, 950, 750) } },
      (m) => sceneOf(m)?.id === eg,
    );
    await g.act(
      { type: 'walls.update', sceneId: eg, add: [900, 0, 900, 100] },
      (m) => !!sceneOf(m),
    );
    // Danach eine sichtbare Änderung: Sie ist die nächste Meldung.
    const next = a.next((m) => m.type === 'below');
    const count = a.messages.filter((m) => m.type === 'below').length;
    await makeToken({ name: 'Licht', x: 500, y: 350 });
    const lamp = await makeToken({ name: 'Lampe', x: 450, y: 450 });
    g.send({ type: 'token.update', id: lamp.id, light: 4 });
    expect(names(belowOf(await next))).toEqual(['Lampe', 'Licht', 'Ork']);
    expect(a.messages.filter((m) => m.type === 'below')).toHaveLength(count + 1);
  });

  it('magische Dunkelheit oben verdeckt den Blick auch im Bild', async () => {
    const { g, a, alex, og, hole, makeToken, image } = await setup();
    await makeToken({});
    await hole();
    const dark = a.next((m) => !!belowOf(m) && names(belowOf(m)).length === 0);
    g.send({ type: 'darkzone.add', sceneId: og, x: 500, y: 400, r: 60 });
    await dark;
    const img = await image(alex);
    if (typeof img === 'number') throw new Error(`Status ${img}`);
    near(img.px(0.5, 0.5), [0, 0, 0, 0]);
    near(img.px(0.05, 0.05), [255, 0, 0, 255]);
  });

  it('Bild nur von der eigenen Szene aus', async () => {
    const { g, a, alex, eg, hole, image } = await setup();
    await hole();
    const moved = a.next((m) => m.type === 'snapshot');
    g.send({ type: 'scene.activate', id: eg });
    await moved;
    expect(await image(alex)).toBe(404);
  });
});

describe('niedrige Wände am Tisch', () => {
  it('halten Spieler am Boden auf, Fliegende nicht', async () => {
    const { g, a, og, ada } = await setup();
    await g.act(
      { type: 'walls.update', sceneId: og, add: [350, 0, 350, 800], top: 2 },
      (m) => sceneOf(m)?.walls[0]?.[4] === 2,
    );
    const err = await a.act(
      { type: 'token.move', id: ada.id, x: 450, y: 400 },
      (m) => m.type === 'error',
    );
    expect(err).toMatchObject({ code: 'blockedByWall' });
    await a.act({ type: 'token.elevate', id: ada.id, elevation: 2 }, (m) => !!tokOf(m));
    await a.act({ type: 'token.move', id: ada.id, x: 450, y: 400 }, (m) => tokOf(m)?.x === 450);
  });

  it('SL ändert die Höhe vorhandener Wände und Türen', async () => {
    const { g, og } = await setup();
    const isOg = (m: ServerMessage) => sceneOf(m)?.id === og;
    await g.act({ type: 'walls.update', sceneId: og, add: [350, 0, 350, 800] }, isOg);
    const wall: [number, number, number, number] = [350, 0, 350, 800];
    const lowered = await g.act(
      { type: 'walls.update', sceneId: og, setTop: { wall, top: 1.5 } },
      isOg,
    );
    expect(sceneOf(lowered)!.walls).toEqual([[...wall, 1.5]]);
    const raised = await g.act(
      { type: 'walls.update', sceneId: og, setTop: { wall, top: null } },
      isOg,
    );
    expect(sceneOf(raised)!.walls).toEqual([wall]);
    const made = await g.act(
      { type: 'walls.update', sceneId: og, addDoor: [400, 0, 460, 0], top: 1 },
      isOg,
    );
    const door = sceneOf(made)!.doors[0]!;
    expect(door.top).toBe(1);
    const changed = await g.act({ type: 'door.update', sceneId: og, id: door.id, top: null }, isOg);
    expect(sceneOf(changed)!.doors[0]).not.toHaveProperty('top');
  });
});
