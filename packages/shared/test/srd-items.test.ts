import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  canUse,
  dawnRecharge,
  entryToSheetItem,
  itemQuickRolls,
  itemSaveDc,
  itemStats,
  itemUse,
  localizeEntry,
  magicValues,
  parseUsesCost,
  sheetItemSchema,
  spellAttackBonus,
  spellDc,
  spendUse,
  type Character,
  type CompendiumEntry,
  type SheetItem,
} from '../src';
import { SCROLL_RANKS, SRD_ITEM_ROWS, itemMeta } from '../src/srd-items';

const items = SRD_ENTRIES.filter((e) => e.kind === 'item');
const byName = (name: string): CompendiumEntry => {
  const e = items.find((x) => x.name === name);
  if (!e) throw new Error(`fehlt: ${name}`);
  return e;
};
const sheet = (name: string) => entryToSheetItem(byName(name));
const english = (e: CompendiumEntry) => entryToSheetItem(localizeEntry(e, 'en'));

describe('Magische Gegenstände des SRD 5.1', () => {
  it('sind vollzählig und eindeutig', () => {
    expect(SRD_ITEM_ROWS).toHaveLength(264);
    for (const pick of ['id', 'name', 'nameEn'] as const)
      expect(new Set(items.map((e) => e[pick].toLowerCase())).size, pick).toBe(items.length);
  });

  it('passen in Kompendium und Bogen', () => {
    for (const e of items) {
      expect(sheetItemSchema.safeParse(entryToSheetItem(e)).success, e.name).toBe(true);
      expect(sheetItemSchema.safeParse(english(e)).success, e.nameEn).toBe(true);
    }
    for (const r of SRD_ITEM_ROWS)
      for (const lang of [0, 1] as const)
        expect(itemMeta(r, lang).length, r.name).toBeLessThanOrEqual(120);
  });

  it('haben auf Deutsch und Englisch dieselben Werte', () => {
    // Name und Kurzinfo der Zauber eines Stabs sind übersetzt, der Rest muss gleich sein.
    const spells = (it: SheetItem) => it.spells?.map((s) => ({ ...s, name: '', note: '' }));
    const facts = (it: SheetItem) => ({
      stats: { ...itemStats(it), spells: spells(it) },
      dawn: dawnRecharge(it),
    });
    const table = (of: (e: CompendiumEntry) => SheetItem) =>
      Object.fromEntries(items.map((e) => [e.name, facts(of(e))]));
    expect(table(english)).toEqual(table(entryToSheetItem));
  });

  it('nennen Einstimmung in der Kurzinfo und im Bogen', () => {
    for (const r of SRD_ITEM_ROWS)
      expect(!!sheet(r.name).magic?.attune, r.name).toBe(r.attune !== undefined);
  });

  it('bringen Ladungen, Kosten, Aufladen und SG mit', () => {
    const wand = sheet('Zauberstab der Feuerbälle');
    expect(wand).toMatchObject({ usesMax: 7, save: { ability: 'dex', dc: 15 } });
    expect(dawnRecharge(wand)).toEqual({ roll: '1d6+1' });
    expect(sheet('Ring des Schutzes').save).toBeUndefined();
  });

  it('bringen Boni mit', () => {
    expect(sheet('Zauberstab des Kriegsmagiers +1').magic).toMatchObject({ spell: 1 });
    expect(sheet('Zwergengürtel').magic?.add).toEqual({ ability: 'con', value: 2 });
  });

  it('kennen Schriftrollen für jeden Grad mit steigendem SG', () => {
    expect(SCROLL_RANKS).toHaveLength(10);
    const dcs = SCROLL_RANKS.map((r) => r.dc);
    expect(dcs).toEqual([...dcs].sort((a, b) => a - b));
    expect(sheet('Zauberschriftrolle (Grad 9)').note).toContain('SG 19, Zauberangriff +11');
  });
});

describe('Magische Gegenstände im Bogen', () => {
  const hero = (items: SheetItem[], values: Character['values'] = {}) => ({
    templateId: 'dnd5e',
    values: { int: '16', con: '15', prof: '3', ...values },
    items,
  });

  it('kosten je Einsatz mehrere Ladungen und sperren bei zu wenig', () => {
    const staff: SheetItem = { ...sheet('Stab des Feuers'), uses: 4, usesCost: 3 };
    const c = hero([staff]);
    expect(canUse(c, staff)).toBe(true);
    const { items: after } = spendUse(c, itemUse(c, staff)!);
    expect(after[0]!.uses).toBe(1);
    expect(canUse(c, after[0]!)).toBe(false);
    expect(() => spendUse(hero(after), itemUse(c, staff)!)).toThrow();
    expect(parseUsesCost('Feuerball kostet 3 Ladungen, sonst 1.')).toBe(3);
    expect(parseUsesCost('Fireball costs 3 charges.')).toBe(3);
    expect(parseUsesCost('Kostet 1 Ladung.')).toBeUndefined();
  });

  it('würfeln mit eigenem SG statt dem des Bogens', () => {
    const wand = sheet('Zauberstab der Feuerbälle');
    const c = hero([wand]);
    expect(spellDc(c)).toBe(14);
    expect(itemSaveDc(c, wand)).toBe(15);
    expect(itemQuickRolls(c)[0]?.save).toMatchObject({ ability: 'dex', dc: 15 });
    expect(itemSaveDc(c, { save: { ability: 'dex', half: true } })).toBe(14);
  });

  it('erhöhen Zauberangriff und Zauber-SG getrennt, nur eingestimmt', () => {
    const wand = sheet('Zauberstab des Kriegsmagiers +1');
    expect(spellAttackBonus(hero([wand]))).toBe(6);
    const on = hero([{ ...wand, attuned: true }]);
    expect(spellAttackBonus(on)).toBe(7);
    expect(spellDc(on)).toBe(14);
    const robe = hero([{ ...sheet('Robe des Erzmagiers'), attuned: true }]);
    expect(spellDc(robe)).toBe(16);
    expect(spellAttackBonus(robe)).toBe(8);
  });

  it('steigern Attribute höchstens bis 20', () => {
    const belt = { ...sheet('Zwergengürtel'), attuned: true };
    expect(magicValues(hero([belt])).con).toBe(17);
    expect(magicValues(hero([belt], { con: '19' })).con).toBe(20);
    expect(magicValues(hero([belt], { con: '22' })).con).toBe('22');
  });
});
