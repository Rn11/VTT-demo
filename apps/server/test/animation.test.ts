import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { animationFormat, type Asset, type ServerMessage } from '@vtt/shared';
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

const W = 40;
const H = 30;
/** Zwei Bilder (rot, blau) als animierte Datei. */
async function animated(format: 'webp' | 'gif'): Promise<Buffer> {
  const px = Buffer.alloc(W * H * 2 * 3);
  for (let i = 0; i < W * H * 2; i++) px[i * 3 + (i < W * H ? 0 : 2)] = 255;
  const strip = sharp(px, { raw: { width: W, height: H * 2, channels: 3, pageHeight: H } });
  return (
    format === 'webp' ? strip.webp({ delay: [100, 100] }) : strip.gif({ delay: [100, 100] })
  ).toBuffer();
}
const still = () =>
  sharp({ create: { width: W, height: H, channels: 3, background: '#0a0' } })
    .png()
    .toBuffer();
const webm = () =>
  fs.readFileSync(path.resolve(import.meta.dirname, '../../../e2e/fixtures/rot-blau.webm'));

async function upload(
  gm: Agent,
  advId: string,
  file: { data: Buffer; type: string },
  poster?: Buffer,
) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.data)], { type: file.type }), 'Wasser.bin');
  if (poster)
    form.append('poster', new Blob([new Uint8Array(poster)], { type: 'image/png' }), 'p.png');
  const r = await gm.request('POST', `/api/adventures/${advId}/assets`, form);
  return { status: r.status, asset: (r.json as { asset?: Asset }).asset };
}
const bytes = async (r: { raw: Response }) => Buffer.from(await r.raw.arrayBuffer());

describe('Animierte Karten und Figuren', () => {
  for (const format of ['webp', 'gif'] as const)
    it(`bewahrt animiertes ${format} neben dem Standbild`, async () => {
      const gm = await setupGm(srv.base);
      const adv = await createAdventure(gm);
      const data = await animated(format);
      const { asset } = await upload(gm, adv.id, { data, type: `image/${format}` });
      expect(animationFormat(asset!.id)).toBe(format);
      expect(asset).toMatchObject({ width: W, height: H });
      const still = await sharp(await bytes(await gm.get(`/api/assets/${asset!.id}`))).metadata();
      expect(still.pages ?? 1).toBe(1);
      const moving = await gm.get(`/api/assets/${asset!.id}?anim=1`);
      expect(moving.raw.headers.get('content-type')).toBe(`image/${format}`);
      expect(await bytes(moving)).toEqual(data);
    });

  it('nimmt Videos nur mit Standbild und passendem Inhalt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const type = 'video/webm';
    expect((await upload(gm, adv.id, { data: webm(), type })).status).toBe(400);
    const fake = Buffer.from('<script>alert(1)</script>');
    expect((await upload(gm, adv.id, { data: fake, type }, await still())).status).toBe(400);
    const { asset } = await upload(gm, adv.id, { data: webm(), type }, await still());
    const moving = await gm.get(`/api/assets/${asset!.id}?anim=1`);
    expect(moving.raw.headers.get('content-type')).toBe(type);
    expect(await bytes(moving)).toEqual(webm());
  });

  it('gewöhnliche Bilder haben keine bewegte Fassung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const { asset } = await upload(gm, adv.id, { data: await still(), type: 'image/png' });
    expect(animationFormat(asset!.id)).toBeNull();
    expect((await gm.get(`/api/assets/${asset!.id}?anim=1`)).status).toBe(404);
  });

  it('Spieler bekommen unter Nebel nie die bewegte Karte, nur das eingebrannte Standbild', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const { asset } = await upload(gm, adv.id, {
      data: await animated('webp'),
      type: 'image/webp',
    });
    const g = await Client.connect(srv.base, adv.id, gm);
    open.push(g);
    const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
    const made = await g.act({ type: 'scene.create', name: 'See' }, isScene);
    const sceneId = (made as { item: { id: string } }).item.id;
    await g.act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
    await g.act({ type: 'scene.update', id: sceneId, mapAssetId: asset!.id }, isScene);
    const url = `/api/assets/${asset!.id}`;
    await g.act({ type: 'fog.update', sceneId, enabled: false }, isScene);
    expect((await alex.get(`${url}?anim=1`)).status).toBe(200);
    await g.act({ type: 'fog.update', sceneId, enabled: true }, isScene);
    expect((await alex.get(`${url}?anim=1`)).status).toBe(404);
    expect((await alex.get(url)).raw.headers.get('content-type')).toContain('image/jpeg');
    expect((await gm.get(`${url}?anim=1`)).status).toBe(200);
  });

  it('Bibliothek, Export und Import nehmen die Bewegung mit, Löschen entfernt sie', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const { asset } = await upload(gm, adv.id, { data: webm(), type: 'video/webm' }, await still());

    const other = await createAdventure(gm);
    const copy = (
      (await gm.post(`/api/adventures/${other.id}/library/${asset!.id}`)).json as { asset: Asset }
    ).asset;
    expect(await bytes(await gm.get(`/api/assets/${copy.id}?anim=1`))).toEqual(webm());

    const zip = await bytes(await gm.get(`/api/adventures/${adv.id}/export`));
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(zip)], { type: 'application/zip' }), 'a.zip');
    const imported = (
      (await gm.request('POST', '/api/import', form)).json as { adventure: { id: string } }
    ).adventure;
    const g = await Client.connect(srv.base, imported.id, gm);
    open.push(g);
    const moved = g.state.assets.find((a) => animationFormat(a.id) === 'webm')!;
    expect(await bytes(await gm.get(`/api/assets/${moved.id}?anim=1`))).toEqual(webm());

    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${asset!.id}`);
    expect((await gm.get(`/api/assets/${asset!.id}?anim=1`)).status).toBe(404);
    // Kopien bleiben.
    expect((await gm.get(`/api/assets/${copy.id}?anim=1`)).status).toBe(200);
  });
});
