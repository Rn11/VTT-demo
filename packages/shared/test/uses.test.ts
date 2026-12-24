import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import {
  ammoIndex,
  canUse,
  freeSlots,
  isConsumable,
  itemUse,
  spellSlots,
  spendUse,
  UseError,
} from '../src/uses';
import { restSheet } from '../src/rest';
import { characterQuickRolls } from '../src/weapons';
import { entryToSheetItem } from '../src/compendium';
import { builtinEntry } from '../src/compendium-i18n';

const item = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});
const spell = (name: string, level: number, p: Partial<SheetItem> = {}): SheetItem =>
  item(name, { kind: 'ability', roll: '8d6', level, ...p });

type Sheet = Pick<Character, 'templateId' | 'values' | 'items' | 'quickRolls'>;
const sheet = (
  items: SheetItem[],
  values: Character['values'] = {},
  templateId = 'dnd5e',
): Sheet => ({
  templateId,
  values,
  items,
  quickRolls: [],
});
const slots = { slotMax1: 4, slot1: 0, slotMax3: 2, slot3: 2, slotMax5: 1 };

describe('Zauberplätze', () => {
  it('liest Plätze mit Maximum, fehlender Stand = voll', () => {
    expect(spellSlots(slots)).toEqual([
      { level: 1, left: 0, max: 4 },
      { level: 3, left: 2, max: 2 },
      { level: 5, left: 1, max: 1 },
    ]);
    expect(freeSlots(slots, 2).map((s) => s.level)).toEqual([3, 5]);
  });

  it('Wirken nimmt den niedrigsten freien Platz ab Zaubergrad', () => {
    const c = sheet([spell('Magisches Geschoss', 1)], slots);
    const spent = spendUse(c, { item: 'Magisches Geschoss' });
    expect(spent.slot).toBe(3);
    expect(spent.values['slot3']).toBe(1);
    expect(c.values['slot3']).toBe(2); // unverändert
  });

  it('gewählter höherer Grad wird genommen, niedrigerer nicht', () => {
    const c = sheet([spell('Feuerball', 3)], slots);
    expect(spendUse(c, { item: 'Feuerball', slot: 5 }).values['slot5']).toBe(0);
    expect(spendUse(c, { item: 'Feuerball', slot: 1 }).slot).toBe(3);
  });

  it('ohne freien Platz: Fehler und gesperrt', () => {
    const c = sheet([spell('Feuerball', 3)], { slotMax3: 1, slot3: 0 });
    expect(() => spendUse(c, { item: 'Feuerball' })).toThrow(UseError);
    expect(canUse(c, c.items[0]!)).toBe(false);
  });

  it('Zaubertricks und Bögen ohne Plätze kosten nichts', () => {
    const trick = sheet([spell('Feuerpfeil', 0)], slots);
    expect(itemUse(trick, trick.items[0]!)).toBeNull();
    const none = sheet([spell('Feuerball', 3)]);
    expect(itemUse(none, none.items[0]!)).toBeNull();
    expect(spendUse(none, { item: 'Feuerball' })).toEqual({ items: none.items, values: {} });
  });

  it('Nutzungen gehen vor Zauberplätzen', () => {
    const c = sheet([spell('Nebelschritt', 2, { uses: 1, usesMax: 1 })], slots);
    const spent = spendUse(c, { item: 'Nebelschritt' });
    expect(spent.items[0]!.uses).toBe(0);
    expect(spent.values).toBe(c.values);
  });
});

describe('Ladungen, Tränke, Munition', () => {
  it('Ladungen: uses − 1, bei 0 Fehler', () => {
    const c = sheet([item('Zauberstab', { roll: '3d4+3', uses: 1, usesMax: 7 })]);
    const spent = spendUse(c, { item: 'Zauberstab' });
    expect(spent.items[0]!.uses).toBe(0);
    expect(() => spendUse({ ...c, items: spent.items }, { item: 'Zauberstab' })).toThrow('noUses');
  });

  it('Tränke: Anzahl − 1, andere Gegenstände nicht', () => {
    const potion = item('Heiltrank', { roll: '2d4+2', qty: 2 });
    const torch = item('Fackel', { roll: '1d4' });
    expect(isConsumable(potion)).toBe(true);
    expect(isConsumable(torch)).toBe(false);
    const c = sheet([potion, torch]);
    expect(spendUse(c, { item: 'Heiltrank' }).items[0]!.qty).toBe(1);
    expect(itemUse(c, torch)).toBeNull();
  });

  it('Fernkampfwaffe verbraucht passende Munition, Armbrust Bolzen', () => {
    const bow = item('Kurzbogen', { roll: '1d6', weapon: 'dex' });
    const xbow = item('Leichte Armbrust', { roll: '1d8', weapon: 'dex' });
    const arrows = item('Pfeile', { qty: 1 });
    const bolts = item('Bolzen', { qty: 0 });
    const c = sheet([bow, xbow, arrows, bolts], { dex: 14 });
    expect(ammoIndex(c.items, bow)).toBe(2);
    expect(ammoIndex(c.items, xbow)).toBe(3);
    expect(spendUse(c, { item: 'Kurzbogen' }).items[2]!.qty).toBe(0);
    expect(() => spendUse(c, { item: 'Leichte Armbrust' })).toThrow('noAmmo');
    const rolls = characterQuickRolls(c);
    expect(rolls.find((q) => q.label === 'Kurzbogen')).toMatchObject({
      use: { item: 'Kurzbogen' },
      usable: true,
    });
    expect(rolls.find((q) => q.label === 'Leichte Armbrust')?.usable).toBe(false);
    // Schaden kostet nichts.
    expect(rolls.find((q) => q.label === 'Kurzbogen ⚔')?.use).toBeUndefined();
  });

  it('Fernkampfwaffe ohne Munition im Inventar und Nahkampf kosten nichts', () => {
    const c = sheet([
      item('Langbogen', { roll: '1d8', weapon: 'dex' }),
      item('Langschwert', { roll: '1d8', weapon: 'str' }),
    ]);
    expect(itemUse(c, c.items[0]!)).toBeNull();
    expect(itemUse(c, c.items[1]!)).toBeNull();
  });

  it('unbekannter Eintrag: Fehler', () => {
    expect(() => spendUse(sheet([]), { item: 'Nichts' })).toThrow('noUses');
  });
});

describe('Rast', () => {
  const c = sheet(
    [
      spell('Kanalisieren', 0, { uses: 0, usesMax: 1, note: 'Erholt sich nach kurzer Rast' }),
      item('Zauberstab', { uses: 2, usesMax: 7 }),
      item('Heiltrank', { qty: 0 }),
    ],
    { ...slots, hp: 3, hpMax: 20, hpTemp: 5 },
  );

  it('kurze Rast: nur Nutzungen mit „kurze Rast“', () => {
    const r = restSheet('2014', c, 'short');
    expect(r.items.map((i) => i.uses)).toEqual([1, 2, null]);
    expect(r.values).toBe(c.values);
  });

  it('lange Rast: Nutzungen, Plätze, TP; Verbrauchtes bleibt weg', () => {
    const r = restSheet('2014', c, 'long');
    expect(r.items.map((i) => i.uses)).toEqual([1, 7, null]);
    expect(r.items[2]!.qty).toBe(0);
    expect(spellSlots(r.values).every((s) => s.left === s.max)).toBe(true);
    expect(r.values).toMatchObject({ hp: 20, hpTemp: 0 });
  });

  it('lange Rast heilt nicht in Call of Cthulhu', () => {
    const coc = sheet([], { hp: 3, hpMax: 12 }, 'coc7');
    expect(restSheet('2014', coc, 'long').values['hp']).toBe(3);
  });
});

describe('Kompendium', () => {
  it('Zauber bringen ihren Grad mit', () => {
    const fireball = builtinEntry('srd-s-fireball');
    expect(fireball).toBeTruthy();
    expect(entryToSheetItem(fireball!).level).toBe(3);
  });
});

describe('Grenzfälle', () => {
  it('gewählter Grad schon leer → niedrigster freie', () => {
    const c = sheet([spell('Feuerball', 3)], { slotMax3: 1, slot3: 1, slotMax4: 1, slot4: 0 });
    expect(spendUse(c, { item: 'Feuerball', slot: 4 }).slot).toBe(3);
  });

  it('Werkzeug mit ähnlichem Namen ist kein Verbrauchsgut, Ellbogen keine Bogenwaffe', () => {
    expect(isConsumable(item("Poisoner's Kit", { roll: '1d4' }))).toBe(false);
    expect(isConsumable(item('Scroll Case', { roll: '1d4' }))).toBe(false);
    expect(isConsumable(item('Kiste', { note: 'Gegenstand – enthält einen Trank' }))).toBe(false);
    const elbow = item('Elbow Strike', { roll: '1d4', weapon: 'dex' });
    expect(ammoIndex([elbow, item('Arrows', { qty: 5 })], elbow)).toBe(-1);
  });
});
