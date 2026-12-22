import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '@vtt/shared';
import { printItems, printSections } from '../src/lib/sheetPrint';

const item = (over: Partial<SheetItem>): SheetItem => ({
  kind: 'item',
  name: 'Seil',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...over,
});
const character = (over: Partial<Character>): Character => ({
  id: 'c',
  name: 'Ada',
  templateId: 'dnd5e',
  values: {},
  custom: [],
  quickRolls: [],
  items: [],
  conditions: [],
  ownerPlayerId: null,
  ...over,
});
const texts = (c: Character) =>
  Object.fromEntries(printSections(c).flatMap((s) => s.fields.map((f) => [f.key, f.text])));

describe('Druckansicht', () => {
  it('lässt Leeres weg und rechnet Boni aus', () => {
    const shown = texts(character({ values: { str: 16, hp: 0, speed: '' } }));
    expect(shown.str).toBe('16 (+3)');
    expect(shown.hp).toBe('0');
    expect(shown.athletics).toBe('+3');
    for (const empty of ['speed', 'dex', 'stealth']) expect(shown).not.toHaveProperty(empty);
    expect(printSections(character({}))).toEqual([]);
  });

  it('listet Zauber nach Grad, mit Wurf und Nutzungen', () => {
    const c = character({
      items: [
        item({ kind: 'ability', name: 'Feuerball', level: 3, roll: '8d6' }),
        item({ kind: 'ability', name: 'Licht' }),
        item({ name: 'Trank', qty: 2, uses: 1, usesMax: 3, note: ' rot ' }),
      ],
    });
    expect(printItems(c, 'ability').map((i) => i.name)).toEqual(['Licht', 'Feuerball']);
    expect(printItems(c, 'ability')[1]!.details).toEqual(['Grad 3', '8W6']);
    expect(printItems(c, 'item')).toEqual([{ name: 'Trank', details: ['2×', '1/3'], note: 'rot' }]);
  });
});
