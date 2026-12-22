import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PORTRAIT_EDGE, type Character, type ServerMessage } from '@vtt/shared';
import { CHARACTER_FILE_MAX_BYTES } from '../src/characterFile';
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

const characterOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? m.item : null;

const form = (data: string | Buffer, name = 'ada.vttchar') => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(Buffer.from(data))]), name);
  return f;
};
const image = () =>
  sharp({ create: { width: 900, height: 900, channels: 3, background: '#3a7' } })
    .png()
    .toBuffer();

const SHEET = {
  values: { str: 16, notes: 'Ä "quote"', darkvision: 18 },
  custom: [{ label: 'Gott', value: 'Tymora' }],
  quickRolls: [{ label: 'Axt', expression: '1d8+3', cost: 'action' as const }],
  items: [
    {
      kind: 'item' as const,
      name: 'Seil',
      qty: 2,
      note: '15 m',
      roll: '',
      uses: null,
      usesMax: null,
    },
  ],
  conditions: ['poisoned' as const],
};

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const target = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: Agent, id = adv.id) => {
    const c = await Client.connect(srv.base, id, agent);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const create = async (c: Client, name: string, ownerPlayerId: string | null) =>
    characterOf(
      await c.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
        (m) => characterOf(m)?.name === name,
      ),
    )!;
  const ada = await create(a, 'Ada', a.state.me.playerId!);
  await g.act(
    { type: 'character.update', id: ada.id, ...SHEET },
    (m) => characterOf(m)?.custom.length === 1,
  );
  const exportUrl = (id = ada.id, as = '') =>
    `/api/adventures/${adv.id}/characters/${id}/export${as}`;
  const importUrl = (id = target.id) => `/api/adventures/${id}/characters/import`;
  const file = async (agent: Agent = alex) => (await agent.get(exportUrl())).json;
  const load = (content: unknown, agent: Agent = gm, id = target.id) =>
    agent.request('POST', importUrl(id), form(JSON.stringify(content)));
  const count = () =>
    Number(
      (
        srv.db
          .prepare('SELECT COUNT(*) AS n FROM characters WHERE adventure_id = ?')
          .get(target.id) as { n: number }
      ).n,
    );
  const files = () => {
    const dir = path.join(srv.dataDir, 'uploads', target.id);
    return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
  };
  return {
    gm,
    adv,
    target,
    alex,
    bea,
    g,
    a,
    ada,
    connect,
    create,
    exportUrl,
    file,
    load,
    count,
    files,
  };
}

describe('Charakter mitnehmen', () => {
  it('Bogen samt Porträt kommt als NSC im anderen Abenteuer an', async () => {
    const { gm, adv, alex, ada, target, connect, file, load } = await setup();
    const picture = new FormData();
    picture.append('file', new Blob([new Uint8Array(await image())]), 'a.png');
    await alex.request('POST', `/api/adventures/${adv.id}/characters/${ada.id}/portrait`, picture);
    const content = await file();
    expect(JSON.stringify(content)).not.toContain(ada.id);
    const g2 = await connect(gm, target.id);
    const seen = g2.next((m) => characterOf(m)?.name === 'Ada');
    const r = await load(content);
    expect(r.status).toBe(200);
    const copy = characterOf(await seen)!;
    expect(copy).toMatchObject({ ...SHEET, id: r.json.id, templateId: 'dnd5e' });
    expect(copy.values).toEqual(content.character.values);
    expect(copy.ownerPlayerId).toBeNull();
    const raw = (await gm.get(`/api/assets/${copy.portrait}`)).raw;
    const meta = await sharp(Buffer.from(await raw.arrayBuffer())).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: PORTRAIT_EDGE });
  });

  it('sichern dürfen nur Besitzer und SL; NSC sind für Spieler unauffindbar', async () => {
    const { gm, alex, bea, g, a, create, exportUrl, adv } = await setup();
    const npc = await create(g, 'Wirt', null);
    expect((await gm.get(exportUrl(npc.id))).status).toBe(200);
    expect((await alex.get(exportUrl())).raw.headers.get('content-disposition')).toContain(
      "filename*=UTF-8''Ada.vttchar",
    );
    expect((await bea.get(exportUrl())).status).toBe(403);
    expect((await alex.get(exportUrl(npc.id))).status).toBe(404);
    // Spieleransicht der SL: gleiche Grenzen wie der Spieler.
    const as = `?as=${a.state.me.playerId}`;
    expect((await gm.get(exportUrl(undefined, as))).status).toBe(200);
    expect((await gm.get(exportUrl(npc.id, as))).status).toBe(404);
    const stranger = await joinPlayer(srv.base, (await createAdventure(gm)).inviteToken, 'Eve');
    expect((await stranger.get(exportUrl())).status).toBe(404);
    srv.db.prepare('UPDATE players SET spectator = 1 WHERE adventure_id = ?').run(adv.id);
    expect((await alex.get(exportUrl())).status).toBe(403);
  });

  it('einlesen darf nur die SL; Spieler merken nichts davon', async () => {
    const { gm, adv, alex, a, file, load, count } = await setup();
    const content = await file();
    expect((await load(content, alex, adv.id)).status).toBe(401);
    expect((await load(content, alex)).status).toBe(401);
    expect(count()).toBe(0);
    const since = a.messages.length;
    const { id } = (await load(content, gm, adv.id)).json;
    expect(JSON.stringify(await a.settle(since))).not.toContain(id);
  });

  it('verwandelt: gesichert wird die eigene Gestalt', async () => {
    const { ada, file } = await setup();
    const saved = { values: { str: 8 }, items: [], quickRolls: [], templateId: 'dnd5e' };
    srv.db
      .prepare('UPDATE characters SET form = ? WHERE id = ?')
      .run(JSON.stringify({ mode: 'polymorph', entryId: 'x', name: 'Wolf', saved }), ada.id);
    const content = await file();
    expect(content.character.values.str).toBe(8);
    expect(JSON.stringify(content)).not.toContain('Wolf');
  });

  it('lehnt Kaputtes, Fremdes und Übergroßes ab, ohne etwas anzulegen', async () => {
    const { gm, target, file, load, count, files } = await setup();
    const content = await file();
    const sheet = content.character;
    const code = async (body: unknown) => (await load(body)).json.code;
    const url = `/api/adventures/${target.id}/characters/import`;
    const raw = async (data: string | Buffer) =>
      (await gm.request('POST', url, form(data))).json.code;
    const b64 = (data: string | Buffer) => Buffer.from(data).toString('base64');
    const before = files();

    expect(await raw('kein json')).toBe('characterFileInvalid');
    expect(await raw('['.repeat(200_000))).toBe('characterFileInvalid');
    expect(await raw(Buffer.alloc(CHARACTER_FILE_MAX_BYTES + 1, 0x20))).toBe('fileTooLarge');
    expect(await code({ ...content, format: 'vtt-adventure' })).toBe('characterFileInvalid');
    expect(await code({ ...content, version: 2 })).toBe('characterFileInvalid');
    const bad = (change: object) => code({ ...content, character: { ...sheet, ...change } });
    expect(await bad({ templateId: 'fremd' })).toBe('characterFileInvalid');
    expect(await bad({ values: { a: { b: 1 } } })).toBe('characterFileInvalid');
    expect(await bad({ quickRolls: [{ label: 'x', expression: '9999d9999' }] })).toBe(
      'quickRollInvalid',
    );
    expect(await bad({ quickRolls: [{ label: ' ', expression: 'd20' }] })).toBe(
      'characterFileInvalid',
    );
    const many = (n: number, v: string) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, v]));
    expect(await bad({ values: many(301, '') })).toBe('tooManyFields');
    expect(await bad({ values: many(20, 'x'.repeat(5000)) })).toBe('sheetTooLarge');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    expect(await code({ ...content, portrait: b64(svg) })).toBe('portraitFormat');
    expect(await code({ ...content, portrait: '../../etc/passwd' })).toBe('characterFileInvalid');
    expect(await code({ ...content, portrait: b64(Buffer.from([0xff, 0xd8, 0xff, 1])) })).toBe(
      'imageUnreadable',
    );
    expect(count()).toBe(0);
    // Manche Editoren setzen beim Speichern ein BOM davor.
    expect(await raw(`\uFEFF${JSON.stringify(content)}`)).toBeUndefined();
    expect(files()).toBe(before);
  });
});
