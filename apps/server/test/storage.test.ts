import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Asset, Scene, ServerMessage, StorageReport, Token } from '@vtt/shared';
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

const itemOf = <T>(m: ServerMessage, kind: string): T | null =>
  m.type === 'upsert' && m.kind === kind ? (m.item as T) : null;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const [g, a] = [await connect(gm), await connect(alex)];
  const upload = async (name: string): Promise<Asset> => {
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#357' } })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), `${name}.png`);
    return (await gm.request('POST', `/api/adventures/${adv.id}/assets`, form)).json.asset;
  };
  const url = `/api/adventures/${adv.id}`;
  const report = async () => (await gm.get(`${url}/storage`)).json as StorageReport;
  const unused = async () => (await report()).files.filter((f) => !f.used).map((f) => f.id);
  const cleanup = (ids: string[], agent = gm) => agent.post(`${url}/storage/cleanup`, { ids });
  const scene = async () =>
    itemOf<Scene>(
      await g.act({ type: 'scene.create', name: 'Halle' }, (m) => !!itemOf(m, 'scene')),
      'scene',
    )!;
  const files = () => fs.readdirSync(path.join(srv.dataDir, 'uploads', adv.id));
  return { gm, adv, alex, g, a, upload, url, report, unused, cleanup, scene, files };
}

describe('Speicherübersicht', () => {
  it('zählt alle Dateien auf der Platte je Datei und je Abenteuer', async () => {
    const { gm, adv, upload, report, files } = await setup();
    const empty = await createAdventure(gm);
    const img = await upload('Burg');
    const size = files()
      .map((f) => fs.statSync(path.join(srv.dataDir, 'uploads', adv.id, f)).size)
      .reduce((x, y) => x + y, 0);
    expect(files().length).toBeGreaterThan(1); // Bild und Vorschau
    expect(await report()).toEqual({ total: size, files: [{ id: img.id, size, used: false }] });
    expect((await gm.get('/api/storage')).json.sizes).toEqual({ [adv.id]: size, [empty.id]: 0 });
  });

  it('erkennt Verwendung in Spalten, JSON-Inhalten und auf der Bühne', async () => {
    const { g, upload, unused, scene, adv } = await setup();
    const [map, tok, table, board, stage, free] = [
      await upload('Karte'),
      await upload('Figur'),
      await upload('Tabelle'),
      await upload('Klang'),
      await upload('Buehne'),
      await upload('Frei'),
    ];
    const sc = await scene();
    await g.act(
      { type: 'scene.update', id: sc.id, mapAssetId: map.id },
      (m) => itemOf<Scene>(m, 'scene')?.mapAssetId === map.id,
    );
    await g.act(
      {
        type: 'token.create',
        sceneId: sc.id,
        name: 'Ork',
        assetId: tok.id,
        color: '#aa3333',
        x: 1,
        y: 1,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => itemOf<Token>(m, 'token')?.name === 'Ork',
    );
    srv.db
      .prepare(
        "INSERT INTO roll_tables (id, adventure_id, name, images, updated_at) VALUES ('t', ?, 'T', ?, 1)",
      )
      .run(adv.id, JSON.stringify([null, table.id]));
    srv.db
      .prepare('UPDATE adventures SET soundboard = ? WHERE id = ?')
      .run(JSON.stringify([{ id: 'k', assetId: board.id }]), adv.id);
    srv.rooms.setStage(adv.id, {
      n: 1,
      title: '',
      body: '',
      assetId: stage.id,
      page: null,
      handoutId: null,
      playerIds: null,
    });
    expect(await unused()).toEqual([free.id]);
  });

  it('löscht nur, was wirklich unbenutzt ist, und meldet es den Spielern nicht', async () => {
    const { g, a, upload, cleanup, scene, files, report } = await setup();
    const [map, free] = [await upload('Karte'), await upload('Frei')];
    const sc = await scene();
    await g.act(
      { type: 'scene.update', id: sc.id, mapAssetId: map.id },
      (m) => itemOf<Scene>(m, 'scene')?.mapAssetId === map.id,
    );
    const { size } = (await report()).files.find((f) => f.id === free.id)!;
    const since = a.messages.length;
    const gone = g.next((m) => m.type === 'remove' && m.kind === 'asset' && m.id === free.id);
    const r = await cleanup([map.id, free.id, 'gibt-es-nicht']);
    expect(r.json).toEqual({ deleted: 1, freed: size });
    await gone;
    expect(files().some((f) => f.startsWith(free.id))).toBe(false);
    expect(files().some((f) => f.startsWith(map.id))).toBe(true);
    expect(JSON.stringify(await a.settle(since))).not.toContain(free.id);
  });

  it('nur die Leitung dieses Abenteuers; fremde Dateien bleiben', async () => {
    const { gm, alex, upload, url, cleanup } = await setup();
    const img = await upload('Burg');
    expect((await alex.get(`${url}/storage`)).status).toBe(401);
    expect((await alex.get('/api/storage')).status).toBe(401);
    expect((await cleanup([img.id], alex)).status).toBe(401);
    const patch = { name: 'X', tags: [] };
    expect((await alex.request('PATCH', `${url}/assets/${img.id}`, patch)).status).toBe(401);
    const other = await createAdventure(gm);
    const r = await gm.post(`/api/adventures/${other.id}/storage/cleanup`, { ids: [img.id] });
    expect(r.json.deleted).toBe(0);
    const foreign = `/api/adventures/${other.id}/assets/${img.id}`;
    expect((await gm.request('PATCH', foreign, patch)).status).toBe(404);
  });

  it('Rückgängig holt eine gelöschte Karte nicht zurück', async () => {
    const { g, upload, cleanup, scene } = await setup();
    const [old, now] = [await upload('Alt'), await upload('Neu')];
    const sc = await scene();
    const show = (id: string) =>
      g.act(
        { type: 'scene.update', id: sc.id, mapAssetId: id },
        (m) => itemOf<Scene>(m, 'scene')?.mapAssetId === id,
      );
    await show(old.id);
    await show(now.id);
    expect((await cleanup([old.id])).json.deleted).toBe(1);
    const m = await g.act({ type: 'history.undo' }, (x) => !!itemOf(x, 'scene'));
    expect(itemOf<Scene>(m, 'scene')!.mapAssetId).toBe(now.id);
  });
});

describe('Namen und Schlagworte', () => {
  it('ändert beides, sichtbar nur für die Leitung', async () => {
    const { gm, g, a, upload, url } = await setup();
    const img = await upload('IMG_1234');
    const since = a.messages.length;
    const seen = g.next((m) => itemOf<Asset>(m, 'asset')?.name === 'Burg');
    const body = { name: ' Burg ', tags: ['Nacht', 'nacht', ' Wald '] };
    const r = await gm.request('PATCH', `${url}/assets/${img.id}`, body);
    expect(r.json.asset).toMatchObject({ id: img.id, name: 'Burg', tags: ['Nacht', 'Wald'] });
    expect(itemOf<Asset>(await seen, 'asset')!.tags).toEqual(['Nacht', 'Wald']);
    expect(JSON.stringify(await a.settle(since))).not.toContain(img.id);
    expect(
      (await gm.request('PATCH', `${url}/assets/${img.id}`, { name: ' ', tags: [] })).status,
    ).toBe(400);
  });

  it('gehen mit: Bibliothek, Kopie, Export und Import', async () => {
    const { gm, adv, upload, url } = await setup();
    const img = await upload('Burg');
    await gm.request('PATCH', `${url}/assets/${img.id}`, { name: 'Burg', tags: ['Wald'] });
    const tagsIn = (id: string) =>
      srv.db.prepare('SELECT tags FROM assets WHERE adventure_id = ?').all(id);
    const expected = [{ tags: '["Wald"]' }];

    const other = await createAdventure(gm);
    const library = (await gm.get(`/api/adventures/${other.id}/library`)).json.assets;
    expect(library[0].tags).toEqual(['Wald']);
    await gm.post(`/api/adventures/${other.id}/library/${img.id}`);
    expect(tagsIn(other.id)).toEqual(expected);

    const copy = (await gm.post(`${url}/copy`, { name: 'Kopie' })).json.adventure;
    expect(tagsIn(copy.id)).toEqual(expected);

    const zip = await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer();
    const form = new FormData();
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'a.zip');
    const loaded = (await gm.request('POST', '/api/import', form)).json.adventure;
    expect(tagsIn(loaded.id)).toEqual(expected);
  });

  it('ändert Schlagworte mehrerer Dateien zugleich, nur für die Spielleitung', async () => {
    const { gm, alex, a, upload, url } = await setup();
    const [one, two, free] = [await upload('Eins'), await upload('Zwei'), await upload('Drei')];
    const many = Array.from({ length: 10 }, (_, i) => `t${i}`);
    await gm.request('PATCH', `${url}/assets/${one.id}`, { name: 'Eins', tags: ['wald', 'alt'] });
    await gm.request('PATCH', `${url}/assets/${two.id}`, { name: 'Zwei', tags: many });
    const since = a.messages.length;
    const body = { ids: [one.id, two.id, 'fremd'], add: ['Wald', 'Nacht'], remove: ['ALT'] };
    const res = await gm.post(`${url}/assets/tags`, body);
    expect(res.json).toEqual({ changed: 1, full: 1 });
    const tagsOf = (id: string) =>
      JSON.parse(
        (srv.db.prepare('SELECT tags FROM assets WHERE id = ?').get(id) as { tags: string }).tags,
      );
    expect([one, two, free].map((x) => tagsOf(x.id))).toEqual([['wald', 'Nacht'], many, []]);
    expect((await alex.post(`${url}/assets/tags`, body)).status).toBeGreaterThanOrEqual(400);
    await a.settle(since);
    expect(JSON.stringify(a.messages.slice(since))).not.toContain(one.id);
  });
});
