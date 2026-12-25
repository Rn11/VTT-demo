import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Asset, ClientMessage, EntityKind, ServerMessage, StorageReport } from '@vtt/shared';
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

type Made = { id: string; body: string; assetId?: string | null };
const itemOf = (m: ServerMessage, kind: EntityKind): Made | null =>
  m.type === 'upsert' && m.kind === kind ? (m.item as unknown as Made) : null;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const [alex, bea] = [
    await joinPlayer(srv.base, adv.inviteToken, 'Alex'),
    await joinPlayer(srv.base, adv.inviteToken, 'Bea'),
  ];
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const [g, a] = [await connect(gm), await connect(alex)];
  const b = await connect(bea);
  const upload = async (name: string): Promise<string> => {
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#357' } })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), `${name}.png`);
    const { json } = await gm.request('POST', `/api/adventures/${adv.id}/assets`, form);
    return (json.asset as Asset).id;
  };
  const load = async (agent: Agent, id: string, query = '') =>
    (await agent.get(`/api/assets/${id}${query}`)).status;
  const make = async (c: Client, msg: ClientMessage, kind: EntityKind): Promise<Made> =>
    itemOf(await c.act(msg, (m) => !!itemOf(m, kind)), kind)!;
  const handout = (body: string) =>
    make(g, { type: 'handout.create', title: 'Brief', body, assetId: null, folder: '' }, 'handout');
  const share = async (id: string, playerIds: string[]) => {
    g.send({ type: 'handout.update', id, visibility: 'some', playerIds });
    await g.settle(0);
  };
  return { gm, adv, alex, bea, g, a, b, upload, load, make, handout, share };
}

const img = (id: string, alt = 'Siegel') => `Sieh: ![${alt}](bild:${id})`;

describe('Bilder in Texten', () => {
  it('ein Spieler lädt das Bild nur, solange er den Text sehen darf', async () => {
    const { gm, alex, bea, a, b, upload, load, handout, share } = await setup();
    const id = await upload('Siegel');
    const h = await handout(img(id));
    for (const query of ['', '?thumb=1', '?max=64', '?anim=1'])
      expect(await load(alex, id, query)).toBe(404);
    expect(await load(gm, id)).toBe(200);

    await share(h.id, [a.state.me.playerId!]);
    const r = await alex.get(`/api/assets/${id}`);
    expect(r.status).toBe(200);
    // Wieder verdeckt zählt auch gegen den Zwischenspeicher des Browsers.
    expect(r.raw.headers.get('cache-control')).toBe('private, no-cache');
    expect(await load(alex, id, '?thumb=1')).toBe(200);
    expect(await load(bea, id)).toBe(404);
    expect(JSON.stringify(b.messages)).not.toContain(id);

    await share(h.id, []);
    expect(await load(alex, id)).toBe(404);
  });

  it('gilt für alle Texte der SL, sonst Gezeigtes bleibt sichtbar', async () => {
    const { alex, g, upload, load, make } = await setup();
    const [note, person, seen] = [await upload('A'), await upload('B'), await upload('C')];
    await make(g, { type: 'note.create', title: 'N', body: img(note), sceneId: null }, 'note');
    const lore = await make(
      g,
      {
        type: 'lore.create',
        kind: 'person',
        name: 'Bodo',
        line: '',
        assetId: seen,
        placeId: null,
        day: null,
        gmText: `${img(person)} ${img(seen)}`,
        shown: false,
      },
      'lore',
    );
    for (const id of [note, person, seen]) expect(await load(alex, id)).toBe(404);
    g.send({ type: 'lore.update', id: lore.id, shown: true });
    await g.settle(0);
    // Der SL-Teil bleibt geheim, das Porträt des Eintrags ist jetzt offen.
    expect(await load(alex, person)).toBe(404);
    expect(await load(alex, seen)).toBe(200);
  });

  it('Hausregeln: Bilder nur aus denen für alle', async () => {
    const { gm, alex, g, upload, load, make } = await setup();
    const id = await upload('Tabelle');
    const rule = await make(
      g,
      { type: 'houseRule.create', title: 'Patzer', body: img(id), shown: false },
      'houseRule',
    );
    expect(await load(alex, id)).toBe(404);
    expect(await load(gm, id)).toBe(200);
    g.send({ type: 'houseRule.update', id: rule.id, shown: true });
    await g.settle(0);
    expect(await load(alex, id)).toBe(200);
  });

  it('mit einer gemerkten ID kommt kein Spieler an ein verdecktes Bild', async () => {
    const { alex, bea, a, b, g, upload, load, make, handout, share } = await setup();
    const id = await upload('Siegel');
    const h = await handout(img(id));
    const own = await make(
      a,
      { type: 'playerNote.create', title: 'Meins', body: img(id, '*Siegel*') },
      'playerNote',
    );
    expect(own.body).toBe('Sieh: \\*Siegel\\*');
    const entry = await make(
      a,
      { type: 'journal.create', title: 'Tag 1', body: img(id) },
      'journal',
    );
    expect(entry.body).toBe('Sieh: Siegel');
    // Fällt das innere Bild weg, darf der Rest kein neues ergeben.
    const nested = `![x](bild:![](bild:![](bild:zz)zz)${id})`;
    const tricky = await make(
      a,
      { type: 'playerNote.create', title: 'Trick', body: nested },
      'playerNote',
    );
    expect(tricky.body).toBe('x');
    a.send({ type: 'chat.send', text: img(id) } as ClientMessage);
    await a.settle(0);
    expect(await load(alex, id)).toBe(404);

    // Wer es sieht, darf es ins Tagebuch übernehmen; andere ändern den Eintrag, das Bild bleibt.
    await share(h.id, [a.state.me.playerId!]);
    const from = a.messages.length;
    a.send({ type: 'journal.update', id: entry.id, body: img(id) });
    await a.settle(from);
    expect(await load(bea, id)).toBe(200);
    const update = b.next((m) => !!itemOf(m, 'journal')?.body.startsWith('Neu'));
    b.send({ type: 'journal.update', id: entry.id, body: `Neu ${img(id)}` });
    expect(itemOf(await update, 'journal')?.body).toBe(`Neu ${img(id)}`);
    await g.settle(0);
  });

  it('Spielertexte sperren kein Bild für andere', async () => {
    const { bea, a, g, upload, load, make } = await setup();
    const id = await upload('Wappen');
    const entry = await make(
      g,
      { type: 'journal.create', title: 'Tag 1', body: img(id) },
      'journal',
    );
    await make(a, { type: 'playerNote.create', title: 'Meins', body: img(id) }, 'playerNote');
    a.send({ type: 'journal.delete', id: entry.id });
    await a.settle(0);
    expect(await load(bea, id)).toBe(200);
  });

  it('Kopie und Export nehmen die Bilder mit, der Speicher zählt sie als benutzt', async () => {
    const { gm, adv, g, upload, make, handout } = await setup();
    const id = await upload('Siegel');
    await handout(`${img(id)} ![Weg](bild:gibtesnicht)`);
    await make(g, { type: 'note.create', title: 'N', body: img(id), sceneId: null }, 'note');
    srv.db.prepare('INSERT INTO prefabs (id, adventure_id, name, data) VALUES (?, ?, ?, ?)').run(
      'p',
      adv.id,
      'Tor',
      JSON.stringify({
        box: { x: 0, y: 0, w: 1, h: 1 },
        sheets: [],
        tokens: [],
        drawings: [],
        regions: [],
        pins: [
          {
            id: 'k',
            x: 0,
            y: 0,
            title: 'Tor',
            text: img(id),
            icon: 'info',
            handoutId: null,
            visible: false,
          },
        ],
      }),
    );
    const { files } = (await gm.get(`/api/adventures/${adv.id}/storage`)).json as StorageReport;
    expect(files).toMatchObject([{ id, used: true }]);

    const copy = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    expect(copy.status).toBe(200);
    const zip = await fetch(`${srv.base}/api/adventures/${adv.id}/export`, {
      headers: { cookie: gm.cookieHeader },
    });
    const form = new FormData();
    form.append('file', new Blob([await zip.arrayBuffer()]), 'a.zip');
    const imported = await gm.post('/api/import', form);
    for (const other of [copy.json.adventure.id, imported.json.adventure.id] as string[]) {
      const one = (sql: string) => srv.db.prepare(sql).get(other) as { v: string };
      const { v: own } = one('SELECT id AS v FROM assets WHERE adventure_id = ?');
      expect(own).not.toBe(id);
      expect(one('SELECT body AS v FROM handouts WHERE adventure_id = ?').v).toBe(
        `${img(own)} Weg`,
      );
      expect(one('SELECT body AS v FROM notes WHERE adventure_id = ?').v).toBe(img(own));
      expect(one('SELECT data AS v FROM prefabs WHERE adventure_id = ?').v).toContain(img(own));
    }
  });
});
