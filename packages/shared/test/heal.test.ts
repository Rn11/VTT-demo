import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  characterQuickRolls,
  healLimit,
  healRange,
  healRoom,
  isHealPool,
  shareEvenly,
  shareFull,
  isHealing,
  withFixedHeal,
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
    // Beide Regelstände: Namen mit zwei Fassungen zählen einmal.
    expect([...new Set(found)].sort()).toMatchInlineSnapshot(`
      [
        "Anhänger der Gesundheit",
        "Gebet der Heilung",
        "Geliehener Atem",
        "Goldener Regen",
        "Gute Beeren",
        "Heilendes Wort",
        "Heiltrank",
        "Heiltrank, groß",
        "Heiltrank, vollkommen",
        "Heiltrank, überlegen",
        "Heiltrunk",
        "Heilung",
        "Klares Blut",
        "Massen-Heilendes Wort",
        "Massen-Heilung",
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

describe('feste Heilung ohne Würfel', () => {
  const heal: SheetItem = {
    kind: 'ability',
    name: 'Heilung',
    qty: 1,
    level: 6,
    note: 'Grad 6 · Hervorrufung · 18 m – Heilt 70 TP (+10 je höherem Grad) und beendet Blindheit.',
    roll: '',
    uses: null,
    usesMax: null,
  };
  it('liest Wert und Zuschlag aus dem Text, deutsch wie englisch', () => {
    expect(withFixedHeal(heal)).toMatchObject({ roll: '70', scale: '10' });
    const en = {
      ...heal,
      note: '60 ft – Restores 70 HP (+10 per higher level) and ends blindness',
    };
    expect(withFixedHeal(en)).toMatchObject({ roll: '70', scale: '10' });
    expect(isHealing({ name: 'Omas Suppe', note: 'Heilt 5 TP.' })).toBe(true);
    expect(isHealing({ name: 'Heiltrank', roll: '7' })).toBe(true);
  });

  it('lässt laufende Heilung, andere Zahlen und Schaden aus', () => {
    for (const note of [
      'Heilt 5 TP je Stufe',
      'Heilt 5 TP jede Runde',
      'Heilt 5 TP/Runde',
      'Heals 1 HP at the start of its turn',
      'Heilt 2 Wunden',
    ])
      expect(isHealing({ name: 'Segen', note })).toBe(false);
    expect(isHealing({ name: 'Klinge', note: 'Heilt 5 TP', weapon: 'str' })).toBe(false);
    expect(withFixedHeal({ ...heal, note: 'Leuchtet' }).roll).toBe('');
  });

  it('trägt einen Schnellwurf mit Zuschlag für höhere Plätze', () => {
    const c = {
      templateId: 'dnd5e',
      values: { slots6: 1, slots6Max: 1 },
      quickRolls: [],
      items: [heal],
    };
    expect(characterQuickRolls(c)).toContainEqual(
      expect.objectContaining({ label: 'Heilung', expression: '70', scale: '10', heal: true }),
    );
  });

  it('Gute Beeren heilen bis zu zehn Figuren um 1', () => {
    const note = 'Berührung – Bis zu zehn Beeren: Eine zu essen (Aktion) heilt 1 TP und sättigt.';
    expect(withFixedHeal({ ...heal, name: 'Gute Beeren', note, level: 1 }).roll).toBe('1');
    expect(healLimit('Gute Beeren', note)).toBe(10);
  });
});

describe('Vorrat verteilen', () => {
  const note =
    'Grad 9 · Hervorrufung · 18 m – Verteilt bis zu 700 TP auf beliebig viele Kreaturen.';

  it('erkennt Massen-Heilung als Vorrat mit festem Wert', () => {
    const it = { name: 'Massen-Heilung', note, roll: '' };
    expect(isHealing(it)).toBe(true);
    expect(withFixedHeal(it).roll).toBe('700');
    expect(isHealPool(note)).toBe(true);
    expect(isHealPool('Distributes up to 700 HP among any number of creatures.')).toBe(true);
    expect(isHealPool('Heilt 70 TP')).toBe(false);
  });

  it('Platz bis zum Maximum oder bis zur Hälfte', () => {
    expect(healRoom({ hp: 5, hpMax: 21 }, {})).toBe(16);
    expect(healRoom({ hp: 5, hpMax: 21 }, { half: true })).toBe(5);
    expect(healRoom({ hp: 15, hpMax: 21 }, { half: true })).toBe(0);
    expect(healRoom({ hp: 5, hpMax: null }, {})).toBeNull();
  });

  it('gleichmäßig: was eine Figur nicht braucht, geht an die anderen', () => {
    expect(shareEvenly(25, [3, 100, 100])).toEqual([3, 11, 11]);
    expect(shareEvenly(10, [100, 100, 100])).toEqual([3, 3, 4]);
    expect(shareEvenly(700, [10, 20])).toEqual([10, 20]);
    expect(shareEvenly(5, [])).toEqual([]);
  });

  it('bis voll: der Reihe nach, bis nichts übrig ist', () => {
    expect(shareFull(25, [10, 20, 5])).toEqual([10, 15, 0]);
  });
});

describe('healRange', () => {
  const at = (note: string, kind: SheetItem['kind'] = 'ability') => healRange({ kind, note });
  it('liest die Reichweite aus der Kurzinfo', () => {
    expect(at('Grad 6 · Hervorrufung · 18 m – Heilt 70 TP')).toBe(18);
    expect(at('6th level · Evocation · 60 ft – Restores 70 HP')).toBe(18);
    expect(at('Grad 5 · 18 m, Kugel 9 m – Bis zu sechs')).toBe(27);
    expect(at('5th level · 60 ft, 30-ft sphere – Up to six')).toBe(27);
    expect(at('Zeitaufwand 10 Minuten, 9 m – Bis zu sechs')).toBe(9);
    expect(at('Zeitaufwand 1 Minute, Berührung, 1 Stunde – Heilt')).toBe(1.5);
    expect(at('Stufe 3 · Priester · nah – Wärme')).toBe(9);
  });
  it('Tränke reichen eine Armlänge, Zauber ohne Angabe prüft niemand', () => {
    expect(at('Trank · gewöhnlich – Heilt 2W4+2 TP.', 'item')).toBe(1.5);
    expect(at('Heilt 5 TP')).toBeUndefined();
  });
});

describe('Zaubermodifikator', () => {
  const entry = (name: string) => {
    const e = BUILTIN_ENTRIES.find((x) => x.name === name)!;
    return {
      kind: 'ability',
      name,
      qty: 1,
      note: e.text,
      roll: e.roll,
      level: e.level,
      scale: e.scale,
    };
  };
  const rolls = (item: object, values: object) =>
    characterQuickRolls({
      templateId: 'dnd5e',
      values,
      items: [{ uses: null, usesMax: null, ...item }],
      quickRolls: [],
    } as unknown as Parameters<typeof characterQuickRolls>[0]).map((q) => q.expression);
  const WIS_16 = { wis: 16, prof: 2, spellDc: 13 };

  it('kommt bei Heilzaubern vom Bogen dazu', () => {
    expect(rolls(entry('Wunden heilen'), WIS_16)).toEqual(['1d8+3']);
    expect(rolls(entry('Gebet der Heilung'), WIS_16)).toEqual(['2d8+3']);
    expect(rolls(entry('Wunden heilen'), { wis: 8, prof: 2, spellDc: 9 })).toEqual(['1d8-1']);
  });

  it('zählt auch beim Schaden der Spirituellen Waffe', () => {
    expect(rolls(entry('Spirituelle Waffe'), WIS_16)).toContain('1d8+3');
  });

  it('lässt von Hand eingetragene Zahlen und Notizen ohne Hinweis stehen', () => {
    expect(rolls({ ...entry('Wunden heilen'), roll: '1d8+4' }, WIS_16)).toEqual(['1d8+4']);
    expect(rolls({ ...entry('Wunden heilen'), note: 'Heilt 1W8 TP.' }, WIS_16)).toEqual(['1d8']);
  });
});
