import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import {
  characterQuickRolls,
  weaponAbilityFromMeta,
  weaponAttack,
  weaponQuickRolls,
} from '../src/weapons';
import { entryToSheetItem } from '../src/compendium';
import { builtinEntry } from '../src/compendium-i18n';
import { pairedDamage } from '../src/attack';

const weapon = (name: string, roll: string, w: SheetItem['weapon'], qty = 1): SheetItem => ({
  kind: 'item',
  name,
  qty,
  note: '',
  roll,
  uses: null,
  usesMax: null,
  ...(w ? { weapon: w } : {}),
});

const sheet = (
  values: Character['values'],
  items: SheetItem[],
  templateId = 'dnd5e',
): Pick<Character, 'templateId' | 'values' | 'items' | 'quickRolls'> => ({
  templateId,
  values,
  items,
  quickRolls: [{ label: 'Eigener', expression: 'd6' }],
});

describe('weaponAbilityFromMeta', () => {
  it('erkennt Nah-, Fern- und Finesse-Waffen, ignoriert magische und andere', () => {
    expect(weaponAbilityFromMeta('Kriegswaffe · vielseitig (1W10)')).toBe('str');
    expect(weaponAbilityFromMeta('Einfache Fernkampfwaffe · 24/96 m')).toBe('dex');
    expect(weaponAbilityFromMeta('Martial weapon · finesse')).toBe('finesse');
    expect(weaponAbilityFromMeta('Magische Waffe · selten')).toBeUndefined();
    expect(weaponAbilityFromMeta('Trank · gewöhnlich')).toBeUndefined();
  });
});

describe('weaponAttack', () => {
  const values = { str: 16, dex: 12, prof: 2 };

  it('D&D 5e: Attribut + Übungsbonus zum Treffen, Attribut zum Schaden', () => {
    expect(weaponAttack(sheet(values, []), weapon('Langschwert', '1d8', 'str'))).toEqual({
      attack: 'd20+5',
      damage: '1d8+3',
      bonus: 5,
    });
  });

  it('Finesse nimmt das bessere Attribut, Fernkampf GE', () => {
    const v = { str: 8, dex: 18, prof: 3 };
    expect(weaponAttack(sheet(v, []), weapon('Rapier', '1d8', 'finesse'))?.attack).toBe('d20+7');
    expect(weaponAttack(sheet(v, []), weapon('Bogen', '1d6', 'dex'))?.damage).toBe('1d6+4');
  });

  it('negativer Modifikator, leere Werte = 0', () => {
    const r = weaponAttack(sheet({ str: 7 }, []), weapon('Knüppel', '1d4', 'str'));
    expect(r).toEqual({ attack: 'd20-2', damage: '1d4-2', bonus: -2 });
    expect(weaponAttack(sheet({}, []), weapon('Knüppel', '1d4', 'str'))?.damage).toBe('1d4');
  });

  it('Shadowdark ohne Übungsbonus', () => {
    const s = sheet({ str: 14, prof: 2 }, [], 'shadowdark');
    expect(weaponAttack(s, weapon('Langschwert', '1d8', 'str'))?.attack).toBe('d20+2');
  });

  it('keine Waffe, ungültiger Wurf oder fremdes System → null', () => {
    expect(weaponAttack(sheet(values, []), weapon('Seil', '1d4', undefined))).toBeNull();
    expect(weaponAttack(sheet(values, []), weapon('Kaputt', 'abc', 'str'))).toBeNull();
    expect(weaponAttack(sheet(values, []), weapon('Fest', '3', 'str'))).toBeNull();
    expect(weaponAttack(sheet(values, [], 'coc7'), weapon('Messer', '1d4', 'str'))).toBeNull();
  });
});

describe('weaponQuickRolls', () => {
  it('liefert ⚔-Paare vor eigenen Schnellwürfen, ohne Anzahl 0', () => {
    const s = sheet({ str: 14, prof: 2 }, [
      weapon('Axt', '1d12', 'str'),
      weapon('Kaputt', '1d6', 'str', 0),
      weapon('Seil', '', undefined),
    ]);
    expect(weaponQuickRolls(s)).toEqual([
      { label: 'Axt', expression: 'd20+4' },
      { label: 'Axt ⚔', expression: '1d12+2' },
    ]);
    const all = characterQuickRolls(s);
    expect(all).toHaveLength(3);
    expect(pairedDamage(all, 0)).toBe('1d12+2');
  });
});

describe('Kompendium → Bogen', () => {
  it('Waffen bringen ihre Waffenart mit, Tränke nicht', () => {
    expect(entryToSheetItem(builtinEntry('srd-i-rapier')!).weapon).toBe('finesse');
    expect(entryToSheetItem(builtinEntry('srd-i-longbow')!).weapon).toBe('dex');
    expect(entryToSheetItem(builtinEntry('srd-i-potion-healing')!).weapon).toBeUndefined();
    expect(entryToSheetItem(builtinEntry('coc-i-revolver')!).weapon).toBeUndefined();
  });
});
