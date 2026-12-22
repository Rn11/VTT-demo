import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import { addDice, cantripSteps, characterLevel, spellRoll } from '../src/upcast';
import { characterQuickRolls } from '../src/weapons';
import { entryToSheetItem } from '../src/compendium';
import { SRD_ENTRIES } from '../src/srd';
import { parseDice } from '../src/dice';
import { sheetItemSchema } from '../src/sheet-item';

const spell = (name: string, level: number, roll: string, scale?: string): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll,
  uses: null,
  usesMax: null,
  level,
  ...(scale ? { scale } : {}),
});
const sheet = (values: Character['values'], items: SheetItem[] = []) => ({
  templateId: 'dnd5e',
  values: { slotMax3: 2, slotMax5: 1, ...values },
  items,
  quickRolls: [],
});
const srd = (id: string) => SRD_ENTRIES.find((e) => e.id === id)!;

describe('addDice', () => {
  it('fasst gleiche Würfel und Zahlen zusammen', () => {
    expect(addDice('8d6', '1d6', 2)).toBe('10d6');
    expect(addDice('3d4+3', '1d4+1', 2)).toBe('5d4+5');
    expect(addDice('2d8+4d6', '1d8', 1)).toBe('3d8+4d6');
  });

  it('hängt fremde Würfel an, behält Abzüge und Behalten', () => {
    expect(addDice('1d8+3', '1d6', 2)).toBe('1d8+3+2d6');
    expect(addDice('2d20kh1-1', '1d20', 1)).toBe('2d20kh1-1+1d20');
  });

  it('ohne Zusatz, 0-mal oder ungültig → unverändert', () => {
    expect(addDice('8d6', undefined, 3)).toBe('8d6');
    expect(addDice('8d6', '1d6', 0)).toBe('8d6');
    expect(addDice('8d6', 'Feuer', 1)).toBe('8d6');
    expect(addDice('', '1d6', 1)).toBe('');
  });
});

describe('characterLevel', () => {
  it('liest Stufe aus „Klasse & Stufe“, Mehrklassen addiert', () => {
    expect(characterLevel({ class: 'Magier 5' })).toBe(5);
    expect(characterLevel({ class: 'Kämpfer 3 / Magier 2' })).toBe(5);
  });

  it('Feld level (Shadowdark) zuerst; unbekannt = 1; begrenzt auf 1–20', () => {
    expect(characterLevel({ level: 7, class: 'Wizard' })).toBe(7);
    expect(characterLevel({ class: 'Magierin' })).toBe(1);
    expect(characterLevel({ class: 'Magier 99' })).toBe(20);
  });

  it('Zaubertrick-Stufen 5, 11, 17', () => {
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(cantripSteps)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe('spellRoll', () => {
  const fireball = spell('Feuerball', 3, '8d6', '1d6');

  it('Upcasting: je Grad über dem Zaubergrad', () => {
    const c = sheet({});
    expect(spellRoll(c, fireball)).toBe('8d6');
    expect(spellRoll(c, fireball, 3)).toBe('8d6');
    expect(spellRoll(c, fireball, 5)).toBe('10d6');
  });

  it('Zaubertrick skaliert mit Charakterstufe', () => {
    const bolt = spell('Feuerpfeil', 0, '1d10', '1d10');
    expect(spellRoll(sheet({ class: 'Magier 4' }), bolt)).toBe('1d10');
    expect(spellRoll(sheet({ class: 'Magier 11' }), bolt)).toBe('3d10');
  });

  it('ohne Skalierung oder Grad bleibt der Wurf', () => {
    expect(spellRoll(sheet({}), spell('Segnen', 1, '1d4'), 3)).toBe('1d4');
    expect(spellRoll(sheet({}), { roll: '1d6', scale: '1d6' }, 5)).toBe('1d6');
  });
});

describe('Kompendium und Schnellwürfe', () => {
  it('SRD-Zauber tragen gültige Skalierung bis zur Bogenzeile', () => {
    const scaled = SRD_ENTRIES.filter((e) => e.scale);
    expect(scaled.length).toBeGreaterThanOrEqual(10);
    for (const e of scaled) {
      expect(() => parseDice(e.scale!), e.id).not.toThrow();
      const it = entryToSheetItem(e);
      expect(it.scale, e.id).toBe(e.scale);
      expect(sheetItemSchema.safeParse(it).success, e.id).toBe(true);
    }
    expect(entryToSheetItem(srd('srd-s-shield')).scale).toBeUndefined();
  });

  it('Schnellwurf: Zaubertrick fertig skaliert, Gradzauber mit scale für den Knopf', () => {
    const c = sheet({ class: 'Magier 5' }, [
      entryToSheetItem(srd('srd-s-fire-bolt')),
      entryToSheetItem(srd('srd-s-fireball')),
    ]);
    const rolls = characterQuickRolls(c);
    // Zauberangriff: W20-Wurf plus „⚔“-Schaden.
    expect(rolls.find((q) => q.label === 'Feuerpfeil')).toMatchObject({
      expression: 'd20+0',
      range: { normal: 36, long: 36 },
    });
    const bolt = rolls.find((q) => q.label === 'Feuerpfeil ⚔')!;
    const ball = rolls.find((q) => q.label === 'Feuerball')!;
    expect(bolt.expression).toBe('2d10');
    expect(bolt.scale).toBeUndefined();
    expect(ball.expression).toBe('8d6');
    expect(ball.scale).toBe('1d6');
    expect(ball.use).toEqual({ item: 'Feuerball', slot: 3 });
  });
});
