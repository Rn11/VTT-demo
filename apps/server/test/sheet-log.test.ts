import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SHEET_LOG_KEEP,
  type Character,
  type ClientMessage,
  type ServerMessage,
  type SheetItem,
  type SheetLogEntry,
} from '@vtt/shared';
import { getOne, toCharacter } from '../src/repo';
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

const item = (name: string, more: Partial<SheetItem> = {}): SheetItem => ({
  ...{ kind: 'item', name, qty: 1, note: '', roll: '', uses: null, usesMax: null },
  ...more,
});
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));

/** Ada, Magierin Stufe 4 von Alex; Bea spielt mit. */
async function setup(values: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, false);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since, 20);
  };
  const created = await run(g, {
    type: 'character.create',
    name: 'Ada',
    templateId: 'dnd5e',
    ownerPlayerId: a.state.me.playerId!,
  });
  const ada = created.flatMap((m) =>
    m.type === 'upsert' && m.kind === 'character' ? [m.item.id] : [],
  )[0]!;
  await run(g, {
    type: 'character.update',
    id: ada,
    values: { class: 'Magier 4', con: 14, int: 16, hp: 20, hpMax: 26, ...values },
  });
  srv.db.exec('DELETE FROM sheet_log');
  const sheet = () => getOne(srv.db, 'characters', toCharacter, ada, adv.id)!;
  const log = async (c: Client): Promise<SheetLogEntry[]> => {
    const got = await run(c, { type: 'sheet.log', characterId: ada });
    const reply = got.find((m) => m.type === 'sheetLog');
    if (reply?.type !== 'sheetLog') throw new Error(`kein Verlauf: ${errors(got).join()}`);
    return reply.entries;
  };
  const edit = (
    c: Client,
    msg: Omit<Extract<ClientMessage, { type: 'character.update' }>, 'type' | 'id'>,
  ) => run(c, { type: 'character.update', id: ada, ...msg });
  const undo = (c: Client, e: SheetLogEntry | undefined) =>
    run(c, { type: 'sheet.undo', id: e!.id });
  return { g, a, b, adv, gm, ada, run, sheet, log, edit, undo };
}

describe('Verlauf des Bogens', () => {
  it('hält fest, wer welches Feld geändert hat, und nimmt es zurück', async () => {
    const { a, g, log, edit, undo, sheet } = await setup();
    await edit(a, { values: { str: 12 } });
    await edit(g, { values: { xp: 300 } });
    const entries = await log(a);
    expect(entries).toMatchObject([
      { cause: 'edit', undo: false, changes: [{ t: 'field', key: 'xp', from: null, to: 300 }] },
      {
        ...{ cause: 'edit', author: 'Alex', undo: true },
        changes: [{ t: 'field', key: 'str', from: null, to: 12 }],
      },
    ]);
    expect(errors(await undo(a, entries[1]))).toEqual([]);
    expect(sheet().values['str']).toBeUndefined();
    expect(sheet().values['xp']).toBe(300);
    const [back, , first] = await log(a);
    expect(back).toMatchObject({ cause: 'undo', undo: true });
    expect(first).toMatchObject({ undone: true, undo: false });
    // Ein zweites Mal geht nicht.
    expect(errors(await undo(a, first))).toEqual(['nothingToUndo']);
  });

  it('fasst Schritte am selben Feld zusammen und vergisst sie, wenn nichts übrig bleibt', async () => {
    const { a, log, edit, undo, sheet } = await setup({ xp: 5 });
    await edit(a, { values: { xp: 6 } });
    await edit(a, { values: { xp: 7 } });
    const entries = await log(a);
    expect(entries.map((e) => e.changes)).toEqual([[{ t: 'field', key: 'xp', from: 5, to: 7 }]]);
    await undo(a, entries[0]);
    expect(sheet().values['xp']).toBe(5);
    srv.db.exec('DELETE FROM sheet_log');
    await edit(a, { values: { xp: 6 } });
    await edit(a, { values: { xp: 5 } });
    expect(await log(a)).toEqual([]);
  });

  it('nur Besitzer und SL lesen und nehmen zurück', async () => {
    const { a, b, g, ada, run, log, edit, undo, sheet } = await setup();
    await edit(g, { values: { str: 8 } });
    await edit(a, { values: { dex: 14 } });
    const [own, byGm] = await log(a);
    expect(errors(await run(b, { type: 'sheet.log', characterId: ada }))).toEqual(['notFound']);
    expect(errors(await undo(b, own))).toEqual(['nothingToUndo']);
    expect(errors(await undo(a, byGm))).toEqual(['nothingToUndo']);
    expect(sheet().values).toMatchObject({ str: 8, dex: 14 });
    expect(b.messages.some((m) => m.type === 'sheetLog')).toBe(false);
    expect((await log(g)).every((e) => e.undo)).toBe(true);
    expect(errors(await undo(g, own))).toEqual([]);
    expect(sheet().values['dex']).toBeUndefined();
  });

  it('nimmt einen falschen Aufstieg samt TP zurück, späterer Schaden bleibt', async () => {
    const { a, g, ada, run, log, edit, undo, sheet } = await setup();
    const before = sheet();
    await run(a, { type: 'character.levelUp', id: ada, cls: 'wizard', hp: 'average' });
    expect(sheet().values['class']).toBe('Magier 5');
    const up = (await log(a)).find((e) => e.cause === 'levelUp');
    expect(up?.undo).toBe(true);
    await edit(g, { values: { hp: Number(sheet().values['hp']) - 3 } });
    expect(errors(await undo(a, up))).toEqual([]);
    const now = sheet();
    expect(now.values).toMatchObject({ class: 'Magier 4', hpMax: 26, hp: 17 });
    expect(now.items).toEqual(before.items);
  });

  it('gewürfelte TP nimmt nur die SL zurück', async () => {
    const { a, g, ada, run, log, undo, sheet } = await setup();
    await run(a, { type: 'character.levelUp', id: ada, cls: 'wizard', hp: 'roll' });
    const [up] = await log(a);
    expect(up).toMatchObject({ cause: 'levelUp', undo: false });
    expect(errors(await undo(a, up))).toEqual(['nothingToUndo']);
    expect(errors(await undo(g, up))).toEqual([]);
    expect(sheet().values['hpMax']).toBe(26);
  });

  it('lässt später Erhaltenes und gleich Benanntes liegen', async () => {
    const { a, g, log, edit, undo, sheet } = await setup();
    const daggers = [item('Dolch'), item('Dolch', { note: 'alt' })];
    await edit(g, { items: daggers });
    await edit(a, { items: [...daggers, item('Trank')] });
    const [added] = await log(a);
    await edit(g, { items: [...daggers, item('Trank', { qty: 3 }), item('Fackel')] });
    expect(errors(await undo(a, added))).toEqual([]);
    expect(sheet().items.map((x) => [x.name, x.qty])).toEqual([
      ['Dolch', 1],
      ['Dolch', 1],
      ['Trank', 2],
      ['Fackel', 1],
    ]);
    await edit(a, { items: daggers });
    const [removed] = await log(a);
    await edit(g, { items: [...daggers, item('Trank')] });
    await undo(a, removed);
    expect(sheet().items.find((x) => x.name === 'Trank')?.qty).toBe(3);
  });

  it('vergisst Änderungen am Ende langer Texte nicht', async () => {
    const { a, log, edit } = await setup();
    const long = 'x'.repeat(300);
    await edit(a, { values: { skills: long } });
    await edit(a, { values: { skills: `${long} eins` } });
    await edit(a, { values: { skills: `${long} zwei` } });
    const entries = await log(a);
    expect(entries).toHaveLength(3);
    expect(JSON.stringify(entries[0]!.changes)).toMatch(/eins.*zwei/);
  });

  it('verlangt bei zwei Aufstiegen die umgekehrte Reihenfolge', async () => {
    const { a, ada, run, log, undo, sheet } = await setup();
    const up = () => run(a, { type: 'character.levelUp', id: ada, cls: 'wizard', hp: 'average' });
    await up();
    await up();
    const [second, first] = (await log(a)).filter((e) => e.cause === 'levelUp');
    expect(errors(await undo(a, first))).toEqual(['sheetUndoLater']);
    expect(errors(await undo(a, second))).toEqual([]);
    expect(errors(await undo(a, first))).toEqual([]);
    expect(sheet().values['class']).toBe('Magier 4');
  });

  it('nimmt eine Rast zurück (nur SL)', async () => {
    const { a, g, ada, run, log, undo, sheet } = await setup({ slot1: 0, slotMax1: 4 });
    await run(a, { type: 'character.rest', id: ada, kind: 'long' });
    expect(sheet().values).toMatchObject({ hp: 26, slot1: 4 });
    const [rest] = await log(a);
    expect(rest?.cause).toBe('rest');
    expect(rest?.changes).toContainEqual({ t: 'field', key: 'slot1', from: 0, to: 4 });
    // Sonst ließe sich nach jedem Trefferwürfel neu würfeln.
    expect(errors(await undo(a, rest))).toEqual(['nothingToUndo']);
    const seen = await undo(g, rest);
    expect(sheet().values).toMatchObject({ hp: 20, slot1: 0 });
    expect(seen.some((m) => m.type === 'message' && m.item.i18n?.key === 'logSheetUndoRest')).toBe(
      true,
    );
  });

  it('Schaden steht im Verlauf, zurück geht er nur einmal: im Protokoll', async () => {
    const { a, g, adv, run, log, edit, sheet } = await setup();
    await edit(a, { values: { hp: 15 } });
    await edit(a, { values: { hp: 12 } });
    const entries = await log(g);
    expect(entries).toMatchObject([
      { undo: false, elsewhere: true, changes: [{ key: 'hp', from: 20, to: 12 }] },
    ]);
    expect(errors(await run(g, { type: 'sheet.undo', id: entries[0]!.id }))).toEqual([
      'nothingToUndo',
    ]);
    const entry = srv.db
      .prepare('SELECT id FROM messages WHERE adventure_id = ? AND hp_undo IS NOT NULL')
      .get(adv.id) as { id: string };
    await run(a, { type: 'hp.undo', messageId: entry.id });
    expect(sheet().values['hp']).toBe(20);
    expect((await log(a))[0]).toMatchObject({ cause: 'undo', undo: false, elsewhere: false });
  });

  it('gibt Spielern ausgegebene Inspiration nicht zurück', async () => {
    const { a, log, edit, undo, sheet } = await setup({ inspiration: true });
    await edit(a, { values: { inspiration: false, str: 9 } });
    const [step] = await log(a);
    await undo(a, step);
    expect(sheet().values['str']).toBeUndefined();
    expect(sheet().values['inspiration']).toBe(false);
  });

  it('meldet, wenn vom Schritt nichts mehr übrig ist', async () => {
    const { a, g, log, edit, undo } = await setup();
    await edit(a, { values: { str: 12 } });
    const [step] = await log(a);
    await edit(g, { values: { str: 13 } });
    expect(errors(await undo(a, step))).toEqual(['sheetUndoStale']);
    expect((await log(a)).find((e) => e.id === step!.id)?.undone).toBe(false);
  });

  it('zählt Gegenstände auf: neu, weg, umbenannt, angelegt', async () => {
    const { a, log, edit, undo, sheet } = await setup();
    await edit(a, { items: [item('Seil'), item('Fackel', { qty: 3 })] });
    await edit(a, { items: [item('Seil', { equipped: true }), item('Kerze', { qty: 2 })] });
    await edit(a, { items: [item('Kerze', { qty: 2 })] });
    const [gone, changed, added] = await log(a);
    expect(gone?.changes).toEqual([{ t: 'loss', kind: 'item', name: 'Seil', qty: 1 }]);
    expect(changed?.changes).toEqual([
      { t: 'item', kind: 'item', name: 'Seil', bits: [{ prop: 'equipped', on: true }] },
      {
        ...{ t: 'item', kind: 'item', name: 'Kerze' },
        bits: [
          { prop: 'name', from: 'Fackel', to: 'Kerze' },
          { prop: 'qty', from: '3', to: '2' },
        ],
      },
    ]);
    expect(added?.changes).toHaveLength(2);
    await undo(a, gone);
    expect(sheet().items.map((x) => x.name)).toEqual(['Seil', 'Kerze']);
  });

  it('Unerkanntes steht für Spieler nur mit Decknamen darin, auch rückwirkend', async () => {
    const { a, g, gm, adv, ada, run, log, edit, sheet } = await setup();
    // Zu einem früheren, echten Trank dieses Namens verrät der Verlauf keinen Zusammenhang.
    await edit(a, { items: [item('Heiltrank')] });
    await edit(a, { items: [] });
    await edit(g, { items: [item('Heiltrank'), item('Flammenzunge', { note: 'brennt' })] });
    const cover = (index: number, name: string, as: string) =>
      run(g, {
        type: 'item.mask',
        at: { in: 'sheet', characterId: ada, index, name },
        name: as,
        note: 'rätselhaft',
      });
    await cover(0, 'Heiltrank', 'Trüber Trank');
    await cover(1, 'Flammenzunge', 'Altes Schwert');
    await edit(g, { items: sheet().items.map((x) => ({ ...x, equipped: true })) });
    const view = await Client.connect(srv.base, adv.id, gm, a.state.me.playerId!);
    open.push(view);
    for (const c of [a, view]) {
      const text = JSON.stringify(await log(c));
      expect(text).not.toContain('Flammenzunge');
      expect(text).not.toContain('brennt');
      expect(text.match(/Heiltrank/g)).toHaveLength(2);
      expect(text).toContain('Altes Schwert');
    }
    expect(JSON.stringify(a.messages.filter((m) => m.type === 'sheetLog'))).not.toContain(
      'Flammenzunge',
    );
    expect(JSON.stringify(await log(g))).toContain('Altes Schwert (Flammenzunge)');
    // Erkannt: Ab hier steht die Wahrheit darin.
    const { secret } = sheet().items[1]!;
    await run(g, {
      type: 'item.identify',
      at: {
        ...{ in: 'sheet', characterId: ada, index: 1, name: 'Altes Schwert' },
        secret: secret!.id,
      },
    });
    expect((await log(a))[0]?.changes).toMatchObject([
      {
        t: 'item',
        bits: [{ prop: 'name', from: 'Altes Schwert', to: 'Flammenzunge' }, { prop: 'note' }],
      },
    ]);
  });

  it('schreibt NSC-Bögen nicht mit und behält nur die letzten Einträge', async () => {
    const { a, g, run, log, edit } = await setup();
    const made = await run(g, {
      ...{ type: 'character.create', name: 'Wirt', templateId: 'free', ownerPlayerId: null },
    });
    const npc = made.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item.id] : [],
    )[0]!;
    await run(g, { type: 'character.update', id: npc, values: { concept: 'Spion' } });
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM sheet_log').get()).toEqual({ n: 0 });
    await edit(a, { values: { str: 1 } });
    for (let i = 1; i <= SHEET_LOG_KEEP; i++)
      srv.db
        .exec(`INSERT INTO sheet_log SELECT 'k${i}', adventure_id, character_id, at - ${i}, author_id,
        author_name, cause, changes, public_changes, undo, elsewhere, gm_only, undone
        FROM sheet_log WHERE id NOT LIKE 'k%'`);
    await edit(a, { values: { dex: 1 } });
    expect(await log(a)).toHaveLength(SHEET_LOG_KEEP);
  });

  it('verschwindet mit dem Bogen', async () => {
    const { a, g, ada, run, edit } = await setup();
    await edit(a, { values: { str: 12 } });
    await run(g, { type: 'character.delete', id: ada });
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM sheet_log').get()).toEqual({ n: 0 });
  });
});
