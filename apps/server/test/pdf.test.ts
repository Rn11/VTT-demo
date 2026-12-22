import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isPdfAsset, type Asset, type ServerMessage, type Stage } from '@vtt/shared';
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

const PDF = Buffer.from('%PDF-1.4\nGeheimes Abenteuer\n%%EOF');
const picture = (background: string) =>
  sharp({ create: { width: 30, height: 40, channels: 3, background } })
    .png()
    .toBuffer();
const blob = (data: Buffer, type: string) => new Blob([new Uint8Array(data)], { type });
const bytes = async (r: { raw: Response }) => Buffer.from(await r.raw.arrayBuffer());

async function upload(gm: Agent, advId: string, data = PDF, withCover = true) {
  const form = new FormData();
  form.append('file', blob(data, 'application/pdf'), "Band 'Eins'.pdf");
  if (withCover) form.append('poster', blob(await picture('#a00'), 'image/png'), 'p.png');
  const r = await gm.request('POST', `/api/adventures/${advId}/assets`, form);
  return { status: r.status, asset: (r.json as { asset?: Asset }).asset! };
}
async function putPage(who: Agent, advId: string, assetId: string, page: number | string) {
  const form = new FormData();
  form.append('file', blob(await picture('#0a0'), 'image/png'), 'page.png');
  return who.request('PUT', `/api/adventures/${advId}/assets/${assetId}/pages/${page}`, form);
}
const stageOf = (m: ServerMessage): Stage | null | undefined =>
  m.type === 'stage' ? m.stage : undefined;
const isHandout = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'handout';

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const { asset } = await upload(gm, adv.id);
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const made = await g.act(
    { type: 'handout.create', title: 'Band', body: '', assetId: asset.id },
    isHandout,
  );
  const handoutId = (made as { item: { id: string } }).item.id;
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  return { gm, adv, alex, bea, asset, g, a, handoutId, pid, url: `/api/assets/${asset.id}` };
}

describe('PDF als Handout', () => {
  it('speichert PDF mit Vorschau und liefert sie der SL nur als Download', async () => {
    const { gm, asset, url } = await setup();
    expect(asset).toMatchObject({ kind: 'pdf', name: "Band 'Eins'", width: 30, height: 40 });
    expect(isPdfAsset(asset.id)).toBe(true);
    const file = await gm.get(url);
    expect(file.raw.headers.get('content-type')).toBe('application/pdf');
    expect(file.raw.headers.get('content-disposition')).toBe(
      `attachment; filename="handout.pdf"; filename*=UTF-8''Band%20%27Eins%27.pdf`,
    );
    expect(await bytes(file)).toEqual(PDF);
    for (const q of ['?thumb=1', '?page=1'])
      expect((await gm.get(url + q)).raw.headers.get('content-type')).toBe('image/webp');
  });

  it('lehnt falschen Inhalt und fehlende Vorschau ab', async () => {
    const { gm, adv } = await setup();
    const fake = Buffer.from('<script>alert(1)</script>');
    expect((await upload(gm, adv.id, fake)).status).toBe(400);
    expect((await upload(gm, adv.id, PDF, false)).status).toBe(400);
  });

  it('Spieler lesen die Datei nur bei freigegebenem Handout', async () => {
    const { alex, bea, g, handoutId, pid, url } = await setup();
    const all = [url, `${url}?thumb=1`, `${url}?page=1`];
    for (const u of all) expect((await alex.get(u)).status).toBe(404);
    const share = (visibility: 'some' | 'none') =>
      g.act(
        { type: 'handout.update', id: handoutId, visibility, playerIds: [pid('Alex')] },
        isHandout,
      );
    await share('some');
    for (const u of all) {
      expect((await alex.get(u)).status).toBe(200);
      expect((await bea.get(u)).status).toBe(404);
    }
    await share('none');
    for (const u of all) expect((await alex.get(u)).status).toBe(404);
  });

  it('Bühne: Empfänger bekommen nur die gezeigte Seite, nie Datei oder andere Seiten', async () => {
    const { gm, adv, alex, bea, asset, g, a, handoutId, pid, url } = await setup();
    for (const n of [2, 3]) expect((await putPage(gm, adv.id, asset.id, n)).status).toBe(200);
    const shown = a.next((m) => !!stageOf(m));
    const playerIds = [pid('Alex')];
    g.send({ type: 'stage.show', handoutId, assetId: null, page: 2, playerIds });
    const first = stageOf(await shown)!;
    expect(first).toMatchObject({ assetId: asset.id, page: 2, handoutId: null });
    const status = async (who: Agent, q: string) => (await who.get(url + q)).status;
    expect(await status(alex, '?page=2')).toBe(200);
    expect(await status(bea, '?page=2')).toBe(404);
    for (const q of ['', '?thumb=1', '?page=1', '?page=3', '?page=x', '?anim=1', '?max=64'])
      expect(await status(alex, q)).toBe(404);

    const turned = a.next((m) => stageOf(m)?.page === 3);
    // Verspätetes Blättern einer früheren Bühne ändert nichts.
    const late = g.next((m) => m.type === 'error');
    g.send({ type: 'stage.page', n: first.n - 1, page: 3 });
    expect(await late).toMatchObject({ code: 'notFound' });
    expect(await status(alex, '?page=2')).toBe(200);
    g.send({ type: 'stage.page', n: first.n, page: 3 });
    expect(stageOf(await turned)!.n).toBe(first.n);
    expect(await status(alex, '?page=3')).toBe(200);
    expect(await status(alex, '?page=2')).toBe(404);

    const closed = a.next((m) => stageOf(m) === null);
    g.send({ type: 'stage.close' });
    await closed;
    expect(await status(alex, '?page=3')).toBe(404);
  });

  it('nur die SL blättert und lädt Seiten hoch; ohne PDF gibt es keine Seite', async () => {
    const { gm, adv, alex, asset, g, a } = await setup();
    const isError = (m: ServerMessage) => m.type === 'error';
    expect((await putPage(alex, adv.id, asset.id, 2)).status).toBe(401);
    for (const n of [0, 2001, '..%2Fx'])
      expect((await putPage(gm, adv.id, asset.id, n)).status).toBe(400);
    const other = await createAdventure(gm);
    expect((await putPage(gm, other.id, asset.id, 2)).status).toBe(404);
    const denied = a.next(isError);
    a.send({ type: 'stage.page', n: 1, page: 2 });
    expect(await denied).toMatchObject({ code: 'forbidden' });
    const none = g.next(isError);
    g.send({ type: 'stage.page', n: 1, page: 2 });
    expect(await none).toMatchObject({ code: 'notFound' });
  });

  it('taugt nicht als Kartenbild', async () => {
    const { asset, g } = await setup();
    const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
    const made = await g.act({ type: 'scene.create', name: 'Halle' }, isScene);
    const id = (made as { item: { id: string } }).item.id;
    const error = g.next((m) => m.type === 'error');
    g.send({ type: 'scene.update', id, mapAssetId: asset.id });
    expect(await error).toMatchObject({ code: 'notFound' });
  });

  it('Bibliothek, Export und Import nehmen die PDF mit, Löschen entfernt sie überall', async () => {
    const { gm, adv, asset, g, url } = await setup();
    await putPage(gm, adv.id, asset.id, 2);
    const other = await createAdventure(gm);
    const copy = (
      (await gm.post(`/api/adventures/${other.id}/library/${asset.id}`)).json as { asset: Asset }
    ).asset;
    expect(isPdfAsset(copy.id)).toBe(true);
    expect(await bytes(await gm.get(`/api/assets/${copy.id}`))).toEqual(PDF);
    expect((await gm.get(`/api/assets/${copy.id}?page=1`)).status).toBe(200);

    const zip = await bytes(await gm.get(`/api/adventures/${adv.id}/export`));
    const form = new FormData();
    form.append('file', blob(zip, 'application/zip'), 'a.zip');
    const imported = (
      (await gm.request('POST', '/api/import', form)).json as { adventure: { id: string } }
    ).adventure;
    const i = await Client.connect(srv.base, imported.id, gm);
    open.push(i);
    const moved = i.state.handouts[0]!.assetId!;
    expect(moved).not.toBe(asset.id);
    expect(await bytes(await gm.get(`/api/assets/${moved}`))).toEqual(PDF);
    expect((await gm.get(`/api/assets/${moved}?page=1`)).status).toBe(200);

    const cleared = g.next((m) => m.type === 'snapshot');
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${asset.id}`);
    expect(((await cleared) as { state: typeof g.state }).state.handouts[0]!.assetId).toBeNull();
    for (const q of ['', '?page=1', '?page=2']) expect((await gm.get(url + q)).status).toBe(404);
  });
});
