import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COMPENDIUM_MAX,
  type CompendiumData,
  type CompendiumEntry,
  type LibraryEntry,
  type MaterialResult,
  type ServerMessage,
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

const item = (name: string, more: Partial<CompendiumData> = {}): CompendiumData => ({
  ...{ kind: 'item', name, nameEn: '', meta: 'Kram', text: 'Leuchtet blau.', roll: '1d6' },
  ...{ level: null, uses: 3, monster: null, system: 'dnd5e', creature: null, assetId: null },
  ...more,
});
const monster = (name: string, assetId: string | null = null): CompendiumData =>
  item(name, {
    ...{ kind: 'monster', roll: '', uses: null, system: 'shadowdark', assetId },
    creature: { values: { ac: 13, hp: 9 }, attacks: [], portrait: 'beast', size: 1 },
  });

const upload = async (agent: Agent, advId: string, color: string) => {
  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: color } })
    .png()
    .toBuffer();
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'krabbe.png');
  return (await agent.post(`/api/adventures/${advId}/assets`, f)).json.asset.id as string;
};

async function setup() {
  const gm = await setupGm(srv.base);
  const from = await createAdventure(gm);
  const to = await createAdventure(gm);
  const connect = async (agent: Agent, id: string) => {
    const c = await Client.connect(srv.base, id, agent);
    open.push(c);
    return c;
  };
  const g = await connect(gm, from.id);
  const t = await connect(gm, to.id);
  const create = async (c: Client, entry: CompendiumData): Promise<CompendiumEntry> => {
    const m = await c.act(
      { type: 'compendium.create', entry },
      (x) => x.type === 'upsert' && x.kind === 'compendium' && x.item.name === entry.name,
    );
    return (m as Extract<ServerMessage, { type: 'upsert' }>).item as CompendiumEntry;
  };
  const url = (id = to.id) => `/api/adventures/${id}/library-compendium`;
  const take = (ids: string[], onSame?: string, agent = gm) =>
    agent.post(url(), { ids, ...(onSame && { onSame }) });
  const list = async (id = to.id) => (await connect(gm, id)).state.compendium;
  const files = (id = to.id) => {
    const dir = path.join(srv.dataDir, 'uploads', id);
    return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
  };
  const save = async (agent = gm, id = from.id) => {
    const r = await agent.get(`/api/adventures/${id}/compendium/export`);
    return { status: r.status, zip: r.status === 200 ? await r.raw.arrayBuffer() : null };
  };
  const load = (zip: ArrayBuffer | Uint8Array, onSame = '', agent = gm, id = to.id) => {
    const f = new FormData();
    f.append('file', new Blob([new Uint8Array(zip)]), 'k.zip');
    const query = onSame && `?onSame=${onSame}`;
    return agent.post(`/api/adventures/${id}/compendium/import${query}`, f);
  };
  return { gm, from, to, g, t, connect, create, url, take, list, files, save, load };
}

const NONE: MaterialResult = { added: 0, replaced: 0, kept: 0, same: [] };

describe('Material aus anderen Abenteuern', () => {
  it('listet Einträge und übernimmt sie samt Bild; Spieler sehen keine Monster', async () => {
    const { gm, from, to, g, create, url, take, list, connect, files } = await setup();
    const assetId = await upload(gm, from.id, '#3a7');
    const crab = await create(g, monster('Moorkrabbe', assetId));
    const lamp = await create(g, item('Laterne'));
    const shown = (await gm.get(url())).json.entries as LibraryEntry[];
    expect(shown.map((e) => [e.name, e.adventureId])).toEqual([
      ['Moorkrabbe', from.id],
      ['Laterne', from.id],
    ]);
    expect(shown[0]).not.toHaveProperty('creature');

    const alex = await connect(await joinPlayer(srv.base, to.inviteToken, 'Alex'), to.id);
    const since = alex.messages.length;
    const r = await take([crab.id, lamp.id]);
    expect(r.json).toEqual({ ...NONE, added: 2 });
    const seen = JSON.stringify(await alex.settle(since));
    expect(seen).toContain('Laterne');
    expect(seen).not.toContain('Moorkrabbe');

    const own = await list();
    expect(own.map((e) => e.name)).toEqual(['Moorkrabbe', 'Laterne']);
    expect(own[0]!.id).not.toBe(crab.id);
    expect(own[0]!.assetId).not.toBe(assetId);
    expect((await gm.get(`/api/assets/${own[0]!.assetId}`)).status).toBe(200);

    // Nochmal: alles schon da, weder Frage noch zweites Bild.
    const before = files();
    expect((await take([crab.id, lamp.id])).json).toEqual({ ...NONE, kept: 2 });
    expect(files()).toBe(before);
  });

  it('fragt bei gleichnamigen und behält, ersetzt oder nimmt beide', async () => {
    const { g, t, create, take, list } = await setup();
    const theirs = await create(g, item('Laterne', { text: 'Leuchtet rot.' }));
    const fresh = await create(g, item('Seil'));
    const mine = await create(t, item(' laterne '.trim()));
    const ids = [theirs.id, fresh.id];

    expect((await take(ids)).json).toEqual({ ...NONE, same: ['Laterne'] });
    expect(await list()).toHaveLength(1);

    expect((await take(ids, 'both')).json).toEqual({ ...NONE, added: 2 });
    expect((await list()).map((e) => [e.name, e.text])).toEqual([
      ['laterne', 'Leuchtet blau.'],
      ['Laterne (2)', 'Leuchtet rot.'],
      ['Seil', 'Leuchtet blau.'],
    ]);
    expect((await take(ids, 'keep')).json).toEqual({ ...NONE, kept: 2 });

    expect((await take(ids, 'replace')).json).toEqual({ ...NONE, replaced: 1, kept: 1 });
    // Gleiche ID: Begegnungen, die auf den Eintrag zeigen, bleiben heil.
    expect((await list()).find((e) => e.id === mine.id)).toMatchObject({
      name: 'Laterne',
      text: 'Leuchtet rot.',
    });
  });

  it('Ersetzen verschont Einträge, die genauso hereinkommen', async () => {
    const { g, t, create, take, list } = await setup();
    const same = await create(g, item('Laterne'));
    const other = await create(g, item('Laterne', { text: 'Leuchtet rot.' }));
    await create(t, item('Laterne'));
    const r = await take([other.id, same.id], 'replace');
    expect(r.json).toEqual({ ...NONE, added: 1, kept: 1 });
    expect((await list()).map((e) => e.text)).toEqual(['Leuchtet blau.', 'Leuchtet rot.']);
  });

  it('gleicher Name in anderer Art oder anderem System zählt nicht als gleichnamig', async () => {
    const { g, t, create, take } = await setup();
    const spell = await create(g, item('Licht', { kind: 'spell', level: 0, uses: null }));
    const other = await create(g, item('Licht', { system: 'shadowdark' }));
    await create(t, item('Licht'));
    expect((await take([spell.id, other.id])).json).toEqual({ ...NONE, added: 2 });
  });

  it('gelöschtes Bild fehlt, der Eintrag kommt trotzdem', async () => {
    const { gm, from, g, create, take, list } = await setup();
    const assetId = await upload(gm, from.id, '#a33');
    const crab = await create(g, monster('Moorkrabbe', assetId));
    await gm.request('DELETE', `/api/adventures/${from.id}/assets/${assetId}`);
    expect((await take([crab.id])).json.added).toBe(1);
    expect((await list())[0]!.assetId).toBeNull();
    expect((await take([crab.id])).json).toEqual({ ...NONE, kept: 1 });
  });

  it('volles Kompendium: Fehler, nichts übernommen, keine Dateireste', async () => {
    const { gm, from, to, g, create, take, files } = await setup();
    const crab = await create(g, monster('Moorkrabbe', await upload(gm, from.id, '#3a7')));
    const add = srv.db.prepare(
      'INSERT INTO compendium (id, adventure_id, kind, data, updated_at) VALUES (?, ?, ?, ?, 0)',
    );
    for (let i = 0; i < COMPENDIUM_MAX; i++)
      add.run(`x${i}`, to.id, 'item', JSON.stringify(item(`Ding ${i}`)));
    const r = await take([crab.id]);
    expect([r.status, r.json.code]).toEqual([400, 'compendiumFull']);
    expect(files()).toBe(0);
  });

  it('fremde Spielleitung, zweite Spielleitung und Spieler kommen nicht heran', async () => {
    const { gm, from, to, g, create, url, take, save, load } = await setup();
    const lamp = await create(g, item('Laterne'));
    await gm.post('/api/gms', { name: 'Zweite', password: 'geheim456' });
    const other = new Agent(srv.base);
    await other.post('/api/login', { name: 'Zweite', password: 'geheim456' });
    const theirs = await createAdventure(other);
    const player = await joinPlayer(srv.base, to.inviteToken, 'Alex');
    const link = (await gm.post(`/api/adventures/${to.id}/cogms`)).json.path as string;
    const co = new Agent(srv.base);
    expect((await co.post(link.replace('/cogm/', '/api/cogm/'), { name: 'Mira' })).status).toBe(
      200,
    );

    // Eigenes Abenteuer, aber fremder Eintrag.
    const foreign = await other.post(url(theirs.id), { ids: [lamp.id] });
    expect([foreign.status, foreign.json.code]).toEqual([404, 'notFound']);
    expect((await other.get(url(theirs.id))).json.entries).toEqual([]);

    const zip = (await save()).zip!;
    for (const agent of [other, player, co, new Agent(srv.base)]) {
      expect((await agent.get(url())).status).toBeGreaterThanOrEqual(401);
      expect((await take([lamp.id], undefined, agent)).status).toBeGreaterThanOrEqual(401);
      expect((await save(agent, from.id)).status).toBeGreaterThanOrEqual(401);
    }
    for (const agent of [other, player, new Agent(srv.base)]) {
      expect((await save(agent, to.id)).status).toBeGreaterThanOrEqual(401);
      expect((await load(zip, '', agent)).status).toBeGreaterThanOrEqual(401);
    }
    // Die zweite Spielleitung darf im eigenen Abenteuer sichern und einlesen.
    expect((await load(zip, '', co)).json.added).toBe(1);
    expect((await save(co, to.id)).status).toBe(200);
  });
});

describe('Material als Datei', () => {
  it('sichert und liest ein, samt Bild; im selben Abenteuer ohne Doppel', async () => {
    const { gm, from, to, g, create, save, load, list, files } = await setup();
    await create(g, monster('Moorkrabbe', await upload(gm, from.id, '#3a7')));
    await create(g, item('Laterne'));
    const { zip } = await save();
    const content = strFromU8(unzipSync(new Uint8Array(zip!))['kompendium.json']!);
    expect(content).not.toContain(from.id);

    const before = files(from.id);
    expect((await load(zip!, '', gm, from.id)).json).toEqual({ ...NONE, kept: 2 });
    expect(files(from.id)).toBe(before);

    expect((await load(zip!)).json).toEqual({ ...NONE, added: 2 });
    const crab = (await list(to.id)).find((e) => e.name === 'Moorkrabbe')!;
    expect((await gm.get(`/api/assets/${crab.assetId}`)).status).toBe(200);

    // Zweites Einlesen: Das umgewandelte Bild wird wiedererkannt.
    const there = files(to.id);
    expect((await load(zip!)).json).toEqual({ ...NONE, kept: 2 });
    expect(files(to.id)).toBe(there);
  });

  it('fragt auch hier bei gleichnamigen', async () => {
    const { g, t, create, save, load, list } = await setup();
    await create(g, item('Laterne', { text: 'Leuchtet rot.' }));
    await create(t, item('Laterne'));
    const { zip } = await save();
    expect((await load(zip!)).json).toEqual({ ...NONE, same: ['Laterne'] });
    expect((await load(zip!, 'replace')).json).toEqual({ ...NONE, replaced: 1 });
    expect((await list()).map((e) => e.text)).toEqual(['Leuchtet rot.']);
    expect((await load(zip!, 'alles')).status).toBe(400);
  });

  it('weist kaputte Dateien ab, ohne etwas zu hinterlassen', async () => {
    const { load, list, files } = await setup();
    const pack = (content: unknown, more: Record<string, Uint8Array> = {}) =>
      zipSync({ 'kompendium.json': strToU8(JSON.stringify(content)), ...more });
    const image = { id: 'a', name: 'Bild', file: 'files/a.webp' };
    const file = (entries: unknown[], images: unknown[] = []) => ({
      ...{ format: 'vtt-compendium', version: 1, entries, images },
    });
    const code = async (zip: Uint8Array) => (await load(zip)).json.code;
    expect(await code(strToU8('kein zip'))).toBe('importNotZip');
    expect(await code(zipSync({ 'adventure.json': strToU8('{}') }))).toBe('materialFileInvalid');
    expect(await code(pack({ ...file([]), version: 2 }))).toBe('materialFileInvalid');
    expect(await code(pack(file([{ ...item('X'), name: '' }])))).toBe('materialFileInvalid');
    // Monster ohne Werte.
    expect(await code(pack(file([item('X', { kind: 'monster' })])))).toBe('materialFileInvalid');
    // Unlesbares Bild.
    const broken = pack(file([item('X', { assetId: 'a' })], [image]), {
      'files/a.webp': strToU8('<svg onload="x">'),
    });
    expect(await code(broken)).toBe('imageUnreadable');
    // Tausend Verweise auf eine Datei füllten sonst die Platte.
    const twice = file([], [image, { ...image, id: 'b' }]);
    expect(await code(pack(twice, { 'files/a.webp': strToU8('x') }))).toBe('materialFileInvalid');
    expect(await list()).toEqual([]);
    expect(files()).toBe(0);
  });

  it('Verweise zeigen nur auf Bilder der Datei, nie auf fremde', async () => {
    const { gm, from, load, list } = await setup();
    const assetId = await upload(gm, from.id, '#3a7');
    const odd = { id: 'p', name: 'Bild', file: '__proto__' };
    const zip = zipSync({
      'kompendium.json': strToU8(
        JSON.stringify({
          ...{ format: 'vtt-compendium', version: 1, images: [odd] },
          entries: [item('Fremd', { assetId }), item('Seltsam', { assetId: 'p' })],
        }),
      ),
    });
    expect((await load(zip)).json.added).toBe(2);
    expect((await list()).map((e) => e.assetId)).toEqual([null, null]);
  });
});
