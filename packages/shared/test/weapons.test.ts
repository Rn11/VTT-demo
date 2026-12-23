import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import {
  characterQuickRolls,
  itemQuickRolls,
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
      { label: 'Axt', expression: 'd20+4', cost: 'attack', range: { melee: 1.5 } },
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

describe('itemQuickRolls / Inventar im Kampf', () => {
  const spell: SheetItem = {
    kind: 'ability',
    name: 'Feuerball',
    qty: 1,
    note: '',
    roll: '8d6',
    uses: null,
    usesMax: null,
    save: { ability: 'dex', half: true },
  };
  const potion: SheetItem = { ...weapon('Heiltrank', '2d4+2', undefined), kind: 'item' };

  it('Zauber mit Rettungswurf tragen SG vom Bogen, Tränke werden normale Würfe', () => {
    const s = sheet({ int: 16, prof: 2 }, [spell, potion]);
    expect(itemQuickRolls(s)).toEqual([
      { label: 'Feuerball', expression: '8d6', save: { ability: 'dex', half: true, dc: 13 } },
      {
        label: 'Heiltrank',
        expression: '2d4+2',
        use: { item: 'Heiltrank' },
        usable: true,
        heal: true,
      },
    ]);
  });

  it('Zauber ohne Schaden (Person festhalten) bleibt wirkbar, leere Würfe nicht', () => {
    const hold = {
      ...spell,
      name: 'Person festhalten',
      roll: '',
      save: { ability: 'wis' as const, half: false, condition: 'paralyzed' as const },
    };
    const empty = { ...potion, name: 'Seil', roll: '' };
    const rolls = itemQuickRolls(sheet({}, [hold, empty]));
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ expression: '', save: { dc: 8, condition: 'paralyzed' } });
  });

  it('ohne Vorrat oder Ladungen nichts; Waffen nicht doppelt', () => {
    const s = sheet({}, [
      { ...spell, uses: 0 },
      { ...potion, qty: 0 },
      weapon('Langschwert', '1d8', 'str'),
    ]);
    expect(itemQuickRolls(s)).toEqual([]);
  });

  it('andere Systeme: Zauber ohne SG, Würfel zählen', () => {
    const s = sheet({}, [spell, weapon('Messer', '1d4', undefined)], 'coc7');
    expect(itemQuickRolls(s)).toEqual([
      { label: 'Feuerball', expression: '8d6' },
      { label: 'Messer', expression: '1d4' },
    ]);
  });

  it('characterQuickRolls: eigener Schnellwurf gleichen Namens ersetzt den abgeleiteten', () => {
    const s = {
      ...sheet({ str: 14 }, [weapon('Langschwert', '1d8', 'str'), potion]),
      quickRolls: [{ label: 'Langschwert', expression: 'd20+9' }],
    };
    expect(characterQuickRolls(s).map((q) => q.label)).toEqual(['Heiltrank', 'Langschwert']);
  });
});
