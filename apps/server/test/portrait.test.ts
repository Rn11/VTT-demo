import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PORTRAIT_MAX_BYTES, type Character, type ServerMessage, type Token } from '@vtt/shared';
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
const tokenOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? m.item : null;

const image = (width = 600, height = width) =>
  sharp({ create: { width, height, channels: 3, background: '#3a7' } })
    .jpeg()
    .withExif({ IFD0: { Copyright: 'geheimer Ort' } })
    .toBuffer();

const form = (data: Buffer, type = 'image/jpeg') => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(data)], { type }), 'ich.jpg');
  return f;
};

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const [g, a, b] = [await connect(gm), await connect(alex), await connect(bea)];
  const create = async (c: Client, name: string, ownerPlayerId: string | null) =>
    characterOf(
      await c.act(
        { type: 'character.create', name, templateId: 'free', ownerPlayerId },
        (m) => characterOf(m)?.name === name,
      ),
    )!;
  const ada = await create(a, 'Ada', a.state.me.playerId!);
  const url = (id = ada.id) => `/api/adventures/${adv.id}/characters/${id}/portrait`;
  const upload = async (agent: Agent, id = ada.id) =>
    agent.request('POST', url(id), form(await image()));
  const files = () => fs.readdirSync(path.join(srv.dataDir, 'uploads', adv.id));
  const stored = () =>
    srv.db.prepare('SELECT portrait FROM characters WHERE id = ?').get(ada.id) as {
      portrait: string | null;
    };
  const place = async () =>
    tokenOf(
      await g.act(
        { type: 'character.place', id: ada.id, x: 175, y: 175 },
        (m) => tokenOf(m)?.name === 'Ada',
      ),
    )!;
  return { gm, adv, alex, bea, g, a, b, ada, create, url, upload, files, stored, place };
}

describe('Eigenes Porträt', () => {
  it('Besitzer lädt hoch: alle sehen es, klein, neu kodiert und ohne Metadaten', async () => {
    const { alex, bea, b, g, ada, upload } = await setup();
    const seen = b.next((m) => !!characterOf(m)?.portrait);
    const inLibrary = g.next((m) => m.type === 'upsert' && m.kind === 'asset');
    const r = await upload(alex);
    expect(r.status).toBe(200);
    expect(characterOf(await seen)).toMatchObject({ id: ada.id, portrait: r.json.portrait });
    await inLibrary;
    const raw = (await bea.get(`/api/assets/${r.json.portrait}`)).raw;
    const meta = await sharp(Buffer.from(await raw.arrayBuffer())).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 512, height: 512 });
    expect(meta.exif).toBeUndefined();
  });

  it('nur Besitzer und SL; NSC-Bögen sind für Spieler unauffindbar', async () => {
    const { gm, bea, alex, g, create, upload, url, stored, adv } = await setup();
    const npc = await create(g, 'Wirt', null);
    expect((await upload(bea)).status).toBe(403);
    expect((await upload(alex, npc.id)).status).toBe(404);
    expect((await upload(gm, npc.id)).status).toBe(200);
    expect((await upload(alex)).status).toBe(200);
    expect((await bea.request('DELETE', url())).status).toBe(403);
    expect(stored().portrait).not.toBeNull();
    const other = await createAdventure(gm);
    const foreign = `/api/adventures/${other.id}/characters/${npc.id}/portrait`;
    expect((await gm.request('POST', foreign, form(await image()))).status).toBe(404);
    // Zum Zuschauer gemacht: darf nichts mehr hochladen.
    srv.db.prepare("UPDATE players SET spectator = 1 WHERE name = 'Alex'").run();
    expect((await upload(alex)).status).toBe(403);
    // Allgemeiner Upload bleibt Sache der SL.
    expect(
      (await alex.request('POST', `/api/adventures/${adv.id}/assets`, form(await image()))).status,
    ).toBe(401);
  });

  it('Porträt eines NSC: Spieler erfahren die Bild-ID nicht', async () => {
    const { gm, g, a, create, upload } = await setup();
    const npc = await create(g, 'Verräter', null);
    const since = a.messages.length;
    const id = (await upload(gm, npc.id)).json.portrait as string;
    await upload(gm, npc.id);
    expect(JSON.stringify(await a.settle(since))).not.toContain(id);
    const library = (
      await gm.request(
        'POST',
        `/api/adventures/${g.state.adventure.id}/assets`,
        form(await image()),
      )
    ).json.asset.id;
    expect(JSON.stringify(await a.settle(since))).not.toContain(library);
  });

  it('neu verknüpfte Figur wechselt vom alten zum neuen Porträt', async () => {
    const { gm, alex, g, create, upload, place } = await setup();
    await upload(alex);
    const tok = await place();
    const npc = await create(g, 'Wirt', null);
    const wirt = (await upload(gm, npc.id)).json.portrait as string;
    const m = await g.act(
      { type: 'token.update', id: tok.id, characterId: npc.id },
      (x) => tokenOf(x)?.characterId === npc.id,
    );
    expect(tokenOf(m)!.assetId).toBe(wirt);
  });

  it('lehnt fremde Formate, zu große Dateien und zu große Maße ab', async () => {
    const { alex, url, files, stored } = await setup();
    const before = files().length;
    const send = async (data: Buffer) => (await alex.request('POST', url(), form(data))).json.code;
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
    expect(await send(svg)).toBe('portraitFormat');
    expect(await send(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]))).toBe('imageUnreadable');
    expect(await send(await image(4097, 10))).toBe('portraitTooBig');
    expect(await send(Buffer.alloc(PORTRAIT_MAX_BYTES + 1, 0xff))).toBe('fileTooLarge');
    expect(files()).toHaveLength(before);
    expect(stored().portrait).toBeNull();
  });

  it('ersetzt das alte Bild samt Datei und bremst zu viele Versuche', async () => {
    const { alex, upload, files, stored } = await setup();
    const before = files().length;
    const first = (await upload(alex)).json.portrait as string;
    const second = (await upload(alex)).json.portrait as string;
    expect(stored().portrait).toBe(second);
    expect(files()).toHaveLength(before + 2);
    expect(files().some((f) => f.startsWith(first))).toBe(false);
    const codes: number[] = [];
    for (let i = 0; i < 9; i++) codes.push((await upload(alex)).status);
    expect(codes.at(-2)).toBe(200);
    expect(codes.at(-1)).toBe(429);
  });

  it('gleichzeitige Uploads hinterlassen genau ein Bild', async () => {
    const { alex, upload, files } = await setup();
    const before = files().length;
    await Promise.all([upload(alex), upload(alex), upload(alex)]);
    expect(files()).toHaveLength(before + 2);
  });

  it('gilt für die Figur; SL-Bild bleibt, Entfernen durch die SL leert beides', async () => {
    const { gm, alex, g, url, upload, place, stored } = await setup();
    const tok = await place();
    expect(tok.assetId).toBeNull();
    const image1 = (await upload(alex)).json.portrait as string;
    const assetOf = (id: string) =>
      (srv.db.prepare('SELECT asset_id AS a FROM tokens WHERE id = ?').get(id) as { a: string }).a;
    expect(assetOf(tok.id)).toBe(image1);

    const own = Object.values(g.state.assets).find((x) => x.kind === 'image')!.id;
    await g.act(
      { type: 'token.update', id: tok.id, assetId: own },
      (m) => tokenOf(m)?.assetId === own,
    );
    await upload(alex);
    expect(assetOf(tok.id)).toBe(own);

    await g.act(
      { type: 'token.update', id: tok.id, assetId: stored().portrait },
      (m) => tokenOf(m)?.assetId === stored().portrait,
    );
    expect((await gm.request('DELETE', url())).status).toBe(200);
    expect(stored().portrait).toBeNull();
    expect(assetOf(tok.id)).toBeNull();
  });

  it('neu gesetzte Figur trägt das Porträt; Rückgängig holt kein gelöschtes Bild zurück', async () => {
    const { alex, g, upload, place, stored } = await setup();
    await upload(alex);
    const tok = await place();
    expect(tok.assetId).toBe(stored().portrait);
    await g.act({ type: 'token.delete', id: tok.id }, (m) => m.type === 'remove');
    await upload(alex);
    const back = await g.act({ type: 'history.undo' }, (m) => tokenOf(m)?.id === tok.id);
    expect(tokenOf(back)!.assetId).toBe(stored().portrait);
  });

  it('Rückgängig einer Bewegung nimmt ein inzwischen hochgeladenes Porträt nicht weg', async () => {
    const { alex, g, upload, place, stored } = await setup();
    const tok = await place();
    await g.act({ type: 'token.move', id: tok.id, x: 245, y: 175 }, (m) => m.type === 'history');
    await upload(alex);
    const back = await g.act({ type: 'history.undo' }, (m) => tokenOf(m)?.x === 175);
    expect(tokenOf(back)!.assetId).toBe(stored().portrait);
  });

  it('Bogen gelöscht: Bild weg, außer die SL nutzt es anderswo', async () => {
    const { alex, gm, g, ada, upload, files, place } = await setup();
    const before = files().length;
    await upload(alex);
    const tok = await place();
    const gone = (id: string) =>
      g.act({ type: 'character.delete', id }, (m) => m.type === 'remove' && m.id === id);
    await gone(ada.id);
    // Die Figur steht noch und zeigt es weiter.
    expect(tok.assetId).not.toBeNull();
    expect(files()).toHaveLength(before + 2);

    const wirt = characterOf(
      await g.act(
        { type: 'character.create', name: 'Wirt', templateId: 'free', ownerPlayerId: null },
        (m) => characterOf(m)?.name === 'Wirt',
      ),
    )!;
    await upload(gm, wirt.id);
    expect(files()).toHaveLength(before + 4);
    await gone(wirt.id);
    await g.settle(0);
    expect(files()).toHaveLength(before + 2);
  });

  it('SL löscht die Datei in der Bibliothek: Verweis am Bogen verschwindet', async () => {
    const { gm, adv, alex, upload, stored } = await setup();
    const id = (await upload(alex)).json.portrait as string;
    expect((await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${id}`)).status).toBe(200);
    expect(stored().portrait).toBeNull();
  });

  it('wandert beim Kopieren des Abenteuers und bei Export/Import mit', async () => {
    const { gm, adv, alex, upload } = await setup();
    const id = (await upload(alex)).json.portrait as string;
    const copy = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const zip = await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer();
    const f = new FormData();
    f.append('file', new Blob([zip], { type: 'application/zip' }), 'x.zip');
    const imported = await gm.request('POST', '/api/import', f);
    for (const target of [copy.json.adventure.id, imported.json.adventure.id]) {
      const row = srv.db
        .prepare("SELECT portrait FROM characters WHERE adventure_id = ? AND name = 'Ada'")
        .get(target) as { portrait: string };
      expect(row.portrait).toBeTruthy();
      expect(row.portrait).not.toBe(id);
      expect((await gm.get(`/api/assets/${row.portrait}`)).status).toBe(200);
    }
  });
});
