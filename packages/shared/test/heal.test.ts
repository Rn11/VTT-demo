import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  characterQuickRolls,
  healLimit,
  isHealing,
  type SheetItem,
} from '../src/index';

const potion = { name: 'Heiltrank', note: 'Trank – Heilt 2W4+2 TP.', roll: '2d4+2' };

describe('isHealing', () => {
  it('erkennt Tränke und Zauber am Namen, auch ohne Text', () => {
    expect(isHealing({ name: 'Heiltrank, groß', roll: '4d4+4' })).toBe(true);
    expect(isHealing({ name: 'Healing Word', roll: '1d4+3' })).toBe(true);
    expect(isHealing({ name: 'Heilende Berührung (3/Tag)', roll: '2d8+2' })).toBe(true);
  });

  it('erkennt Selbstgemachtes am Text', () => {
    expect(isHealing({ name: 'Omas Suppe', note: 'Heilt 1W6 TP.', roll: '1d6' })).toBe(true);
    expect(isHealing({ name: 'Broth', note: 'You regain 1d6 HP.', roll: '1d6' })).toBe(true);
  });

  it('lässt Angriffe, Schaden, Rettungswürfe und leere Würfe aus', () => {
    expect(isHealing({ ...potion, roll: '' })).toBe(false);
    expect(isHealing({ ...potion, roll: 'd20+5' })).toBe(false);
    expect(isHealing({ ...potion, damageType: 'poison' })).toBe(false);
    expect(isHealing({ ...potion, save: { ability: 'con', dc: 10, half: true } })).toBe(false);
    expect(
      isHealing({ name: 'Trank des Gifts', note: 'Wie ein Heiltrank. 3W6 Gift', roll: '3d6' }),
    ).toBe(false);
  });

  it('trifft im Kompendium genau die heilenden Einträge, deutsch wie englisch', () => {
    const found = BUILTIN_ENTRIES.filter(
      (e) => e.kind !== 'monster' && isHealing({ name: e.name, note: e.text, roll: e.roll }),
    ).map((e) => e.name);
    expect(found.sort()).toMatchInlineSnapshot(`
      [
        "Gebet der Heilung",
        "Geliehener Atem",
        "Goldener Regen",
        "Heilendes Wort",
        "Heiltrank",
        "Heiltrank, groß",
        "Heiltrank, vollkommen",
        "Heiltrank, überlegen",
        "Heiltrunk",
        "Klares Blut",
        "Massen-Heilendes Wort",
        "Massen-Wunden heilen",
        "Notfallset",
        "Regeneration",
        "Restaurative Salbe",
        "Warmer Strom",
        "Wunden heilen",
        "Wunden schließen",
        "Wundsalbe",
      ]
    `);
  });
});

describe('healLimit', () => {
  it('ein Ziel, bei Massenzaubern sechs', () => {
    expect(healLimit('Heilendes Wort')).toBe(1);
    expect(healLimit('Massen-Heilendes Wort')).toBe(6);
    expect(healLimit('Mass Cure Wounds')).toBe(6);
    expect(healLimit('Kreis', 'Alle Verbündeten heilen 4W8 TP')).toBe(20);
  });
});

describe('Schnellwürfe', () => {
  it('kennzeichnen Heilung aus Inventar und eigenen Würfen', () => {
    const item: SheetItem = { kind: 'item', qty: 1, uses: null, usesMax: null, ...potion };
    const rolls = characterQuickRolls({
      templateId: 'dnd5e',
      values: {},
      items: [item],
      quickRolls: [
        { label: 'Selbstheilung', expression: '2d8+2' },
        { label: 'Klaue', expression: '1d6' },
      ],
    });
    const heals = Object.fromEntries(rolls.map((q) => [q.label, q.heal === true]));
    expect(heals).toMatchObject({ Heiltrank: true, Selbstheilung: true, Klaue: false });
  });
});
