import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  EDITIONS,
  addMonsterSpells,
  characterQuickRolls,
  localizeEntry,
  monsterQuickRolls,
  monsterSheetValues,
  monsterSpells,
  parseSpellcasting,
  parseStatblock,
  sheetSpells,
  spendUse,
  type CompendiumEntry,
  type Edition,
  type SheetItem,
} from '../src';
import { CASTER } from './statblock-fixtures';

const entry = (name: string): CompendiumEntry =>
  BUILTIN_ENTRIES.find((e) => e.monster && e.name === name)!;
/** Bogen, wie ihn der Server beim Einsetzen anlegt. */
function sheetOf(name: string) {
  const m = entry(name).monster!;
  const base = {
    templateId: 'dnd5e',
    values: monsterSheetValues(m, 'HG'),
    items: [] as SheetItem[],
    quickRolls: monsterQuickRolls(m),
  };
  return { ...base, ...addMonsterSpells(base, monsterSpells(m)!) };
}
const itemOf = (c: { items: SheetItem[] }, name: string) => c.items.find((i) => i.name === name)!;
const cast = (text: string) =>
  monsterSpells(
    { traits: [{ name: 'Spellcasting', text }], actions: [], cr: '5' },
    { lang: 'en' },
  )!;

describe('Zauber der SRD-Monster', () => {
  const casters = BUILTIN_ENTRIES.filter((e) =>
    [...(e.monster?.traits ?? []), ...(e.monster?.actions ?? [])].some((t) =>
      /^zauberwirken/i.test(t.name),
    ),
  );

  const tables = EDITIONS.flatMap((x) => casters.map((e) => [e.name, x, e] as const));
  it.each(tables)(
    '%s (Regelstand %s): alle Zauber bekannt, deutsch wie englisch',
    (_name, edition, e) => {
      const de = monsterSpells(e.monster!, { edition })!;
      const en = monsterSpells(localizeEntry(e, 'en').monster!, { lang: 'en', edition })!;
      expect(de.unknown).toEqual([]);
      expect(en.unknown).toEqual([]);
      expect(en.values).toEqual(de.values);
      const facts = (list: SheetItem[]) => list.map((i) => [i.level, i.uses, i.atWill, i.save]);
      // Seit 2024 stehen die Zauber je Sprache alphabetisch, die Reihenfolge weicht also ab.
      const sorted = (list: SheetItem[]) =>
        facts(list)
          .map((f) => JSON.stringify(f))
          .sort();
      expect(sorted(en.items)).toEqual(sorted(de.items));
    },
  );

  it('nimmt die Zauber aus dem Regelstand des Abenteuers', () => {
    const text = 'Spell save DC 13. 1st level (4 slots): cure wounds.';
    const m = { traits: [{ name: 'Spellcasting', text }], actions: [], cr: '5' };
    const roll = (edition: Edition) => monsterSpells(m, { lang: 'en', edition })!.items[0]!.roll;
    expect(roll('2014')).toContain('1d8');
    expect(roll('2024')).toContain('2d8');
  });

  it('kein Monster mit SG im Zaubermerkmal bleibt ohne Knöpfe', () => {
    expect(casters.length).toBeGreaterThan(25);
  });

  it('Magier: Plätze, SG, Angriff und Zaubertrick nach Zauberstufe', () => {
    const c = sheetOf('Magier');
    expect(c.values).toMatchObject({ spellDc: 14, slotMax3: 3, slot5: 1 });
    const rolls = characterQuickRolls(c);
    const roll = (label: string) => rolls.find((q) => q.label === label);
    expect(roll('Feuerpfeil')?.expression).toBe('d20+6');
    // Stufe 9 (nicht HG 6): zwei Würfel.
    expect(roll('Feuerpfeil ⚔')?.expression).toBe('2d10');
    expect(roll('Feuerball')).toMatchObject({ save: { ability: 'dex', dc: 14 }, use: { slot: 3 } });
    // Die alte Aktion „Feuerball“ ohne Platz ist weg, der Dolch bleibt.
    expect(roll('Feuerball ⚔')).toBeUndefined();
    expect(roll('Dolch')).toBeDefined();
  });

  it('„3/Tag“ und „beliebig oft“ kosten keinen Platz, der Grad zählt trotzdem', () => {
    const c = sheetOf('Höllenschlundteufel');
    expect(itemOf(c, 'Feuerball')).toMatchObject({ atWill: true, uses: null });
    expect(spendUse(c, { item: 'Feuerball' })).toMatchObject({ slot: 3, items: c.items });
    const spent = spendUse(c, { item: 'Feuerwand' });
    expect(spent.slot).toBe(4);
    expect(itemOf(spent, 'Feuerwand')).toMatchObject({ uses: 2, usesMax: 3 });
  });
});

describe('Zauberlisten aus Büchern', () => {
  it('liest den eingefügten Werteblock', () => {
    const m = parseStatblock(CASTER)!.entry.monster!;
    const s = monsterSpells(m, { lang: 'en' })!;
    expect(s.unknown).toEqual([]);
    expect(s.items.map((i) => i.name)).toEqual([
      'Druidcraft',
      'Produce Flame',
      'Entangle',
      'Fog Cloud',
      'Healing Word',
      'Barkskin',
    ]);
    expect(s.values).toMatchObject({ casterLevel: 4, spellDc: 13, slotMax1: 4, slotMax2: 3 });
    expect(s.values).not.toHaveProperty('spellAttack');
  });

  it('2024: unter den Aktionen, mit festem höherem Grad', () => {
    const s = monsterSpells(
      {
        traits: [],
        actions: [
          {
            name: 'Spellcasting',
            text: 'The mage casts one of the following spells, using Intelligence as the spellcasting ability (spell save DC 14):\nAt Will: Detect Magic, Light, Mage Armor (included in AC)\n2/Day Each: Fireball (level 5 version), Invisibility\n1/Day: Fly.',
            hit: null,
            damage: '',
          },
        ],
        cr: '6',
      },
      { lang: 'en' },
    )!;
    expect(s.unknown).toEqual([]);
    expect(itemOf(s, 'Fireball')).toMatchObject({ level: 5, roll: '10d6', uses: 2 });
    expect(itemOf(s, 'Mage Armor').atWill).toBe(true);
    expect(itemOf(s, 'Light')).not.toHaveProperty('atWill');
    expect(itemOf(s, 'Fly').uses).toBe(1);
  });

  it('Deutsch wie im Buch', () => {
    const s = parseSpellcasting(
      'Der Priester ist ein Zauberwirker der 5. Stufe. Sein Attribut zum Zauberwirken ist Weisheit (Zauberrettungswurf-SG 13, +5 auf Treffer mit Zauberangriffen). Vorbereitet:\nZaubertricks (beliebig oft): Licht\n1. Grad (4 Plätze): Wunden heilen,\nHeiligtum\nJe 3-mal täglich: Segnen',
    )!;
    expect(s).toMatchObject({ dc: 13, attack: 5, level: 5 });
    expect(s.slots[0]).toBe(4);
    expect(s.spells.map((x) => [x.name, x.supply.kind])).toEqual([
      ['Licht', 'atWill'],
      ['Wunden heilen', 'slot'],
      ['Heiligtum', 'slot'],
      ['Segnen', 'daily'],
    ]);
  });

  it('Paktmagie, Eigennamen und Unbekanntes', () => {
    const s = cast(
      'The warlock is a 7th-level spellcaster (spell save DC 15, +8 to hit with spell attacks). Cantrips (at will): fire bolt. 1st–4th level (2 4th-level slots): Melf’s acid arrow, moon laser*, fireball.',
    );
    expect(s.values).toMatchObject({ slotMax4: 2, spellAttack: 8 });
    expect(s.values).not.toHaveProperty('slotMax1');
    expect(s.items.map((i) => i.name)).toEqual(['Fire Bolt', 'Acid Arrow', 'Fireball']);
    expect(s.unknown).toEqual(['moon laser']);
  });

  it('zwei Merkmale: der abweichende SG steht am Zauber', () => {
    const s = monsterSpells(
      {
        traits: [
          { name: 'Zauberwirken', text: 'Stufe 5, Zauber-SG 15. Grad 3 (2): Feuerball.' },
          { name: 'Angeborenes Zauberwirken', text: 'Zauber-SG 12. 1/Tag: Donnerwoge.' },
        ],
        actions: [],
        cr: '5',
      },
      {},
    )!;
    expect(s.values.spellDc).toBe(15);
    expect(itemOf(s, 'Feuerball').save).not.toHaveProperty('dc');
    expect(itemOf(s, 'Donnerwoge').save?.dc).toBe(12);
  });

  it('eigene Zauber der SL gehen vor', () => {
    const own = { ...BUILTIN_ENTRIES.find((e) => e.name === 'Feuerball')!, id: 'x', roll: '9d9' };
    const custom = [{ ...own, source: 'custom' as const }];
    const m = entry('Magier').monster!;
    expect(itemOf(monsterSpells(m, { custom })!, 'Feuerball').roll).toBe('9d9');
  });

  it('ohne Zauberliste nichts; sinnloser Text bleibt schnell', () => {
    expect(parseSpellcasting('Wirkt gern Zauber.')).toBeNull();
    expect(monsterSpells(entry('Ghul').monster!)).toBeNull();
    const start = Date.now();
    parseSpellcasting('Grad 1 (4 ('.repeat(200) + ' 1/ 1- (,'.repeat(200));
    parseSpellcasting(`At will: ${'a (b, '.repeat(330)}`);
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('Vorhandene Bögen', () => {
  const old = {
    templateId: 'dnd5e',
    values: {
      class: 'HG 6',
      features:
        'Magieresistenz: Vorteil.\n\nZauberwirken: Stufe 9, Zauber-SG 14, +6 auf Zauberangriffe. Z. B. Feuerpfeil, Schild, Feuerball.\n\nZäh: Ja.',
      slotMax1: 2,
    },
  };

  it('liest den Text, auch die alte Kurzform ohne Plätze', () => {
    const s = sheetSpells(old)!;
    expect(s.items.map((i) => i.name)).toEqual(['Feuerpfeil', 'Schild', 'Feuerball']);
    expect(s.values).toMatchObject({ slotMax1: 4, slotMax5: 1, casterLevel: 9 });
    expect(sheetSpells({ ...old, templateId: 'shadowdark' })).toBeNull();
  });

  it('überschreibt nichts und verdoppelt nichts', () => {
    const c = { ...old, items: [], quickRolls: [] };
    const once = addMonsterSpells(c, sheetSpells(old)!);
    expect(once.values.slotMax1).toBe(2);
    expect(addMonsterSpells(once, sheetSpells(old)!).items).toHaveLength(3);
  });
});

describe('Liste ohne Punkt am Ende', () => {
  const names = (text: string) => parseSpellcasting(text)?.spells.map((s) => s.name);

  it('Leerzeile und Fußnote gehören nicht zum letzten Zauber', () => {
    expect(names('3/day each: misty step, fly\n\nThe mage can swap places, too.')).toEqual([
      'misty step',
      'fly',
    ]);
    expect(names('9th level (1 slot): time stop\n\n*The archmage casts these first.')).toEqual([
      'time stop',
    ]);
    expect(names('1. Grad (4 Plätze): Schild*\n*Der Magier wirkt ihn vorher.')).toEqual(['Schild']);
  });

  it('umgebrochene Listen laufen weiter', () => {
    expect(names('At will: light,\nmage hand\n1/day: fly')).toEqual(['light', 'mage hand', 'fly']);
  });
});
