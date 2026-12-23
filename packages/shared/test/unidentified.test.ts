import { describe, expect, it } from 'vitest';
import {
  addEntryToItems,
  addLoot,
  basePriceOf,
  builtinEntry,
  canStudy,
  catalogItem,
  hasStaleSecret,
  identifySpell,
  itemStats,
  itemStatsSchema,
  keepSecrets,
  maskGoods,
  maskItem,
  normalizeParty,
  playerLoot,
  playerShops,
  publicGoods,
  publicItem,
  studyAfterRest,
  revealGoods,
  revealItem,
  sameStats,
  sheetItemSchema,
  type LootPile,
  type Shop,
  type SheetItem,
} from '../src';

const cover = { id: 's1', name: 'Glänzender Stab', note: 'aus dunklem Holz' };
const wand = catalogItem('Zauberstab der Feuerbälle')!;
const sword = catalogItem('Langschwert +1')!;
const plate = catalogItem('Plattenpanzer +2')!;
const goods = (it: SheetItem) => ({ name: it.name, note: it.note, stats: itemStats(it) });

describe('unerkannte Gegenstände', () => {
  it('verdeckt Name, Notiz, Wurf und Ladungen und stellt sie wieder her', () => {
    const hidden = maskItem({ ...wand, qty: 2 }, cover);
    expect(hidden).toMatchObject({ name: cover.name, note: cover.note, qty: 2, roll: '' });
    expect(hidden.uses).toBeNull();
    expect(sheetItemSchema.parse(hidden)).toEqual(hidden);
    expect(revealItem(hidden)).toEqual({ ...wand, qty: 2 });
  });

  it('Spieler bekommen nur die Kennung', () => {
    for (const it of [wand, sword, plate]) {
      const seen = JSON.stringify([
        publicItem(maskItem(it, cover)),
        publicGoods(maskGoods(goods(it), cover)),
      ]);
      expect(seen).not.toContain(it.name);
      expect(seen).not.toContain('real');
      expect(seen).not.toContain('magic');
      expect(seen).not.toContain(it.note.slice(0, 20));
    }
  });

  it('Waffe und Rüstung bleiben ohne Bonus nutzbar', () => {
    const blade = maskItem(sword, { ...cover, name: 'Langschwert' });
    expect(blade).toMatchObject({ weapon: sword.weapon, roll: sword.roll });
    expect(blade.magic).toBeUndefined();
    expect(plate.armor!.base).toBe(20);
    expect(maskItem({ ...plate, equipped: true }, cover)).toMatchObject({
      armor: { category: 'heavy', base: 18 },
      equipped: true,
    });
  });

  it('Umbenennen behält die Wahrheit', () => {
    const again = maskItem(maskItem(wand, cover), { id: 's2', name: 'Stecken', note: '' });
    expect(again.secret).toMatchObject({ id: 's2', real: { name: wand.name } });
    expect(revealItem(again)).toEqual(wand);
  });

  it('Notizen der Spieler überstehen das Erkennen', () => {
    const hidden = maskItem(wand, cover);
    const noted = { ...hidden, note: `${cover.note}, summt nachts` };
    expect(revealItem(noted).note).toBe(`${wand.note}\n, summt nachts`);
    expect(revealGoods(maskGoods(goods(wand), cover)).note).toBe(wand.note);
  });

  it('stapelt nie: Ladungen gehören zum Stück', () => {
    const a = maskGoods(goods(wand), cover);
    const b = maskGoods(goods(wand), { ...cover, id: 's2' });
    expect(sameStats(a.stats, publicGoods(a).stats)).toBe(true);
    expect(sameStats(a.stats, b.stats)).toBe(false);
    const one = addLoot([], { ...a, qty: 1 });
    expect(addLoot(one, { ...a, qty: 1 })).toHaveLength(2);
    // Gleichnamiges Gewöhnliches zählt nicht dazu.
    expect(addLoot(one, { name: cover.name, note: '', qty: 1 })).toHaveLength(2);
    const entry = builtinEntry('srd-i-longsword')!;
    const blade = maskItem(sword, { ...cover, name: entry.name });
    expect(addEntryToItems([blade], entry)).toHaveLength(2);
  });

  it('Spieler ändern nur Notiz, Ausrüstung und weniger Stück', () => {
    const old = [maskItem({ ...sword, qty: 2 }, cover)];
    const seen = publicItem(old[0]!);
    const sent = { ...seen, name: 'Exkalibur', roll: '9d9', qty: 7, note: 'meins', equipped: true };
    const [kept, copy] = keepSecrets(old, [sent, sent]);
    expect(kept).toEqual({ ...old[0], note: 'meins', equipped: true });
    // Kopien und erfundene Kennungen verlieren das Geheimnis.
    expect(copy!.secret).toBeUndefined();
    const faked = { ...seen, secret: { id: 'x', real: { name: 'Krone', note: '' } } };
    expect(keepSecrets(old, [faked])[0]!.secret).toBeUndefined();
  });

  it('Beute, Laden und Kasse: Wahrheit bleibt gespeichert, Spieler sehen sie nicht', () => {
    const it0 = { id: 'i', qty: 1, ...maskGoods(goods(wand), cover) };
    expect(itemStatsSchema.parse(it0.stats)).toEqual(it0.stats);
    expect(normalizeParty({ coins: 0, items: [it0] }).items[0]).toEqual(it0);
    const pile = { id: 'l', state: 'open', items: [it0] } as unknown as LootPile;
    const shop = { open: true, wares: [{ ...it0, price: 5, stock: 1 }] } as unknown as Shop;
    const seen = JSON.stringify([playerLoot([pile]), playerShops([shop])]);
    expect(seen).toContain(cover.name);
    expect(seen).not.toContain(wand.name);
  });

  it('Händler nimmt Unerkanntes nicht zum Listenpreis', () => {
    const blade = maskGoods(goods(sword), { ...cover, name: 'Langschwert' });
    expect(basePriceOf({ wares: [] }, blade, 'dnd5e')).toBeNull();
    expect(basePriceOf({ wares: [] }, publicGoods(blade), 'dnd5e')).toBeNull();
    const ware = { ...blade, id: 'w', price: 400, stock: 1 };
    expect(basePriceOf({ wares: [ware] }, publicGoods(blade), 'dnd5e')).toBe(400);
  });

  it('neuer Deckname behält Notizen der Spieler', () => {
    const noted = { ...maskItem(wand, cover), note: `${cover.note}\nsummt` };
    const again = maskItem(noted, { id: 's2', name: 'Stecken', note: 'krumm' });
    expect(again.note).toBe('krumm\nsummt');
    expect(revealItem(again).note).toBe(`${wand.note}\nsummt`);
  });

  it('fehlende Kennung und gelöschte Zwillinge kosten nichts', () => {
    const hidden = maskItem({ ...wand, qty: 3 }, cover);
    const { secret: _s, ...bare } = publicItem(hidden);
    expect(keepSecrets([hidden], [bare])).toEqual([hidden]);
    // Gerade erst verdeckt, der Spieler schickt noch den alten Stand.
    expect(keepSecrets([hidden], [{ ...wand, qty: 3 }])).toEqual([hidden]);
    const single = { ...hidden, qty: 1, equipped: true };
    expect(keepSecrets([single, hidden], [publicItem(hidden)])).toEqual([hidden]);
    expect(hasStaleSecret([wand], [publicItem(hidden)])).toBe(true);
    expect(hasStaleSecret([hidden], [publicItem(hidden)])).toBe(false);
  });

  it('kurze Rast erlaubt das Untersuchen, die lange beendet es', () => {
    const dnd = { templateId: 'dnd5e' };
    const short = studyAfterRest(dnd, {}, true);
    expect(canStudy({ ...dnd, values: short })).toBe(true);
    expect(studyAfterRest(dnd, short, false)).toEqual({});
    expect(studyAfterRest({ templateId: 'shadowdark' }, {}, true)).toEqual({});
  });

  it('findet den Zauber in beiden Sprachen', () => {
    const spell = { ...wand, kind: 'ability' as const };
    const has = (name: string, templateId = 'dnd5e') =>
      identifySpell({ templateId, items: [{ ...spell, name }] }) !== undefined;
    expect([has('Identifizieren'), has('Identify (Ritual)'), has('Licht')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(has('Identify', 'shadowdark')).toBe(false);
  });
});
