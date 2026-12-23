import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Message, RollTable, ServerMessage, TableProposal } from '@vtt/shared';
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

const isTable = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'rollTable';
const isMsg = (m: ServerMessage) => m.type === 'message';
const isResult = (m: ServerMessage) => m.type === 'tableResult';
const isError = (m: ServerMessage) => m.type === 'error';
const itemOf = (m: ServerMessage) => (m as unknown as { item: RollTable }).item;
const messageOf = (m: ServerMessage) => (m as unknown as { item: Message }).item;
const roll = async (c: Client, id: string, hidden: boolean, index?: number) =>
  (await c.act({ type: 'table.roll', id, hidden, index }, isResult)) as unknown as TableProposal;

async function upload(gm: Agent, advId: string): Promise<string> {
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: '#a00' },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'krone.png');
  const res = await gm.request('POST', `/api/adventures/${advId}/assets`, form);
  expect(res.status).toBe(200);
  return res.json.asset.id as string;
}

describe('Zufallstabellen', () => {
  it('bleiben geheim, würfeln offen oder verdeckt, nur für die Spielleitung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);
    const since = a.messages.length;
    const gSince = g.messages.length;

    const created = await g.act(
      { type: 'table.create', name: 'Begegnungen', rows: [' Goblins ', '', 'Händler'] },
      isTable,
    );
    const table = created.type === 'upsert' && created.kind === 'rollTable' ? created.item : null;
    expect(table?.rows).toEqual(['Goblins', 'Händler']);
    expect(JSON.stringify(await a.settle(since))).not.toContain('Begegnungen');
    expect(a.state.rollTables).toEqual([]);

    // Würfeln ist nur ein Vorschlag an die SL: nichts im Protokoll, nichts beim Spieler.
    const proposal = await g.act(
      { type: 'table.roll', id: table!.id, hidden: true },
      (x) => x.type === 'tableResult',
    );
    expect(proposal.type === 'tableResult' && proposal.hidden).toBe(true);
    const index = proposal.type === 'tableResult' ? proposal.index : -1;
    expect([0, 1]).toContain(index);
    await g.act(
      { type: 'table.roll', id: table!.id, hidden: false },
      (x) => x.type === 'tableResult',
    );
    const seen = await a.settle(since);
    expect(seen.some((x) => isMsg(x) || x.type === 'tableResult')).toBe(false);
    expect((await g.settle(gSince)).some(isMsg)).toBe(false);

    // Verdeckt übernommen: Ereigniskarte nur für die SL.
    const secret = await g.act(
      {
        type: 'table.accept',
        id: table!.id,
        resultId: (await roll(g, table!.id, true, 1)).resultId,
        hidden: true,
      },
      isMsg,
    );
    expect(secret.type === 'message' && secret.item).toMatchObject({
      kind: 'event',
      roll: null,
      hidden: true,
      text: 'Begegnungen: Händler',
      i18n: { key: 'logTableEvent', params: { table: 'Begegnungen', result: 'Händler' } },
    });
    expect((await a.settle(since)).some(isMsg)).toBe(false);

    // Offen übernommen: alle sehen die Karte, ohne Würfel.
    const shown = a.next(isMsg);
    const { resultId } = await roll(g, table!.id, false, 0);
    g.send({ type: 'table.accept', id: table!.id, resultId, hidden: false });
    const m = await shown;
    expect(m.type === 'message' && m.item).toMatchObject({
      kind: 'event',
      roll: null,
      text: 'Begegnungen: Goblins',
    });

    // Schon übernommen: derselbe Wurf zählt kein zweites Mal.
    const bad = await g.act(
      { type: 'table.accept', id: table!.id, resultId, hidden: false },
      (x) => x.type === 'error',
    );
    expect(bad.type).toBe('error');

    const denied = await a.act(
      { type: 'table.roll', id: table!.id, hidden: false },
      (x) => x.type === 'error',
    );
    expect(denied.type).toBe('error');
    const deniedAccept = await a.act(
      { type: 'table.accept', id: table!.id, resultId, hidden: false },
      (x) => x.type === 'error',
    );
    expect(deniedAccept.type).toBe('error');

    // Export/Import nimmt die Tabelle mit.
    const zip = await gm.request('GET', `/api/adventures/${adv.id}/export`);
    expect(zip.status).toBe(200);
  });
  it('löst Würfel und Untertabellen auf; Spieler sehen nur das fertige Ergebnis', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);
    const image = await upload(gm, adv.id);

    const loot = itemOf(
      await g.act({ type: 'table.create', name: 'Schätze', rows: ['1–4: Krone'] }, isTable),
    );
    const main = itemOf(
      await g.act(
        { type: 'table.create', name: 'Funde', rows: ['2–12: 1W4 Truhen, [Schätze]'], dice: '2W6' },
        isTable,
      ),
    );
    expect(main).toMatchObject({ dice: '2W6', images: [null] });
    const withImage = await g.act(
      { type: 'table.image', id: loot.id, index: 0, assetId: image },
      isTable,
    );
    expect(itemOf(withImage).images).toEqual([image]);

    const since = a.messages.length;
    const result = await roll(g, main.id, false);
    expect(result.text).toMatch(/^[1-4] Truhen, Krone$/);
    expect(result.steps).toHaveLength(3);
    const shown = a.next(isMsg);
    g.send({ type: 'table.accept', id: main.id, resultId: result.resultId, hidden: false });
    expect(messageOf(await shown)).toMatchObject({ text: `Funde: ${result.text}`, image });
    expect((await alex.request('GET', `/api/assets/${image}`)).status).toBe(200);
    // Vorrat, Namen der Untertabelle und Einzelwürfe bleiben bei der SL.
    const seen = JSON.stringify(await a.settle(since));
    expect(seen).not.toContain('Schätze');
    expect(seen).not.toContain('steps');

    // Export und Import nehmen Würfel und Bild mit.
    const zip = await gm.request('GET', `/api/adventures/${adv.id}/export`);
    const file = new FormData();
    const blob = new Blob([await zip.raw.arrayBuffer()], { type: 'application/zip' });
    file.append('file', blob, 'x.zip');
    const copy = await gm.request('POST', '/api/import', file);
    const c = await Client.connect(srv.base, copy.json.adventure.id, gm);
    open.push(c);
    const byName = (name: string) => c.state.rollTables.find((x) => x.name === name)!;
    expect(byName('Funde')).toMatchObject({ dice: '2W6', rows: main.rows, images: [null] });
    const copied = byName('Schätze').images[0]!;
    expect(copied).not.toBe(image);
    expect(c.state.assets.some((x) => x.id === copied)).toBe(true);

    // Gelöschtes Bild verschwindet aus Tabelle und Protokoll.
    const fresh = g.next((m) => m.type === 'snapshot');
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${image}`);
    await fresh;
    expect(g.state.rollTables.find((x) => x.id === loot.id)!.images).toEqual([null]);
    expect(g.state.messages.some((m) => m.image)).toBe(false);
  });

  it('prüft Würfelausdruck, Zeile und Bild; Bilder folgen ihrer Zeile', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const other = await createAdventure(gm);
    const g = await Client.connect(srv.base, adv.id, gm);
    open.push(g);
    const image = await upload(gm, adv.id);
    const foreign = await upload(gm, other.id);
    const { id } = itemOf(
      await g.act({ type: 'table.create', name: 'T', rows: ['a', 'b'] }, isTable),
    );
    await g.act({ type: 'table.image', id, index: 1, assetId: image }, isTable);
    const moved = await g.act({ type: 'table.update', id, rows: ['b', '', 'a', 'c'] }, isTable);
    expect(itemOf(moved)).toMatchObject({ rows: ['b', 'a', 'c'], images: [image, null, null] });

    await g.act({ type: 'table.update', id, dice: 'Quatsch' }, isError);
    await g.act({ type: 'table.update', id, dice: '7' }, isError);
    await g.act({ type: 'table.image', id, index: 9, assetId: image }, isError);
    await g.act({ type: 'table.image', id, index: 0, assetId: foreign }, isError);
    await g.act({ type: 'table.roll', id, hidden: false, index: 9 }, isError);
    const cleared = await g.act({ type: 'table.update', id, dice: '' }, isTable);
    expect(itemOf(cleared)).toMatchObject({ dice: '', images: [image, null, null] });
  });
});

describe('Ziehen ohne Zurücklegen', () => {
  const setup = async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);
    const create = async (name: string, rows: string[], once: boolean) =>
      itemOf(await g.act({ type: 'table.create', name, rows, once }, isTable));
    return { g, a, create };
  };

  it('hakt erst bei der Übernahme ab, auch in der Untertabelle, und legt wieder zurück', async () => {
    const { g, create } = await setup();
    const sub = await create('Funde', ['Ring', 'Krone'], true);
    const main = await create('Raum', ['Hier liegt: [Funde]'], false);
    expect(sub).toMatchObject({ once: true, used: [false, false] });

    const first = await roll(g, main.id, false);
    const ticked = g.next(isTable);
    g.send({ type: 'table.accept', id: main.id, resultId: first.resultId, hidden: true });
    const afterFirst = itemOf(await ticked);
    expect(afterFirst.id).toBe(sub.id);
    expect(afterFirst.used.filter(Boolean)).toHaveLength(1);

    const second = await roll(g, main.id, false);
    expect(new Set([first.text, second.text]).size).toBe(2);
    expect(second).not.toHaveProperty('drawn');

    const all = await g.act({ type: 'table.mark', id: sub.id, index: 0, used: true }, isTable);
    const both = await g.act({ type: 'table.mark', id: sub.id, index: 1, used: true }, isTable);
    expect([itemOf(all).used[0], itemOf(both).used]).toEqual([true, [true, true]]);
    expect(await g.act({ type: 'table.roll', id: sub.id, hidden: true }, isError)).toMatchObject({
      code: 'tableAllDrawn',
    });
    // Ausdrücklich gewählt geht weiterhin.
    expect((await roll(g, sub.id, true, 1)).text).toBe('Krone');

    const reset = itemOf(await g.act({ type: 'table.reset', id: sub.id }, isTable));
    expect(reset.used).toEqual([false, false]);
  });

  it('behält Haken beim Umsortieren und findet die gezogene Zeile wieder', async () => {
    const { g, create } = await setup();
    const t = await create('Gerüchte', ['a', 'b', 'c'], true);
    await g.act({ type: 'table.mark', id: t.id, index: 0, used: true }, isTable);
    const { resultId } = await roll(g, t.id, true, 2);
    const moved = await g.act({ type: 'table.update', id: t.id, rows: ['c', 'b', 'a'] }, isTable);
    expect(itemOf(moved).used).toEqual([false, false, true]);
    const ticked = await g.act({ type: 'table.accept', id: t.id, resultId, hidden: true }, isTable);
    expect(itemOf(ticked).used).toEqual([true, false, true]);
  });

  it('hakt Beute sofort ab, ohne Karte; Spieler dürfen und sehen nichts', async () => {
    const { g, a, create } = await setup();
    const t = await create('Beute', ['5 GM'], true);
    const since = g.messages.length;
    const ticked = g.next(isTable);
    const r = await g.act({ type: 'table.roll', id: t.id, hidden: true, loot: true }, isResult);
    expect(r).toMatchObject({ text: '5 GM', loot: true });
    expect(itemOf(await ticked).used).toEqual([true]);
    expect((await g.settle(since)).some(isMsg)).toBe(false);

    for (const msg of [
      { type: 'table.mark', id: t.id, index: 0, used: false },
      { type: 'table.reset', id: t.id },
    ] as const)
      expect((await a.act(msg, isError)).type).toBe('error');
    expect(JSON.stringify(a.messages)).not.toContain('5 GM');
  });
});
