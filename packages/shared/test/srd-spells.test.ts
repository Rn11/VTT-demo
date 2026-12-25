import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  buffForSpell,
  classSpellOptions,
  entryToSheetItem,
  levelUpSpellOptions,
  localizeEntry,
  spellKeyOf,
  summonForSpell,
  type CompendiumEntry,
} from '../src';
import { parseAttackRange } from '../src/range';
import { castingCost } from '../src/economy';
import { CLASS_SPELLS } from '../src/spell-classes';
import { SRD_SPELL_ROWS } from '../src/srd-spells';
import { characterQuickRolls } from '../src/weapons';

const SPELLS = SRD_ENTRIES.filter((e) => e.kind === 'spell');
const srd = (key: string): CompendiumEntry => SPELLS.find((e) => spellKeyOf(e) === key)!;
const item = (key: string) => entryToSheetItem(srd(key));

/** Was das Programm aus einem Zauber liest (Ziel: Deutsch und Englisch gleich). */
const mechanics = (e: CompendiumEntry) => {
  const it = entryToSheetItem(e);
  const attack = /zauberangriff|spell attack/i.test(it.note);
  return {
    save: it.save,
    damageType: it.damageType,
    concentration: it.concentration,
    cost: castingCost(it.note),
    attack,
    range: attack ? parseAttackRange(it.note) : undefined,
  };
};

describe('SRD-Zauber Grad 0–9', () => {
  it('sind vollständig (Anzahl je Grad nach SRD 5.1) und eindeutig benannt', () => {
    const perLevel = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(
      (l) => SPELLS.filter((e) => e.level === l).length,
    );
    expect(perLevel).toEqual([24, 49, 54, 42, 31, 37, 31, 20, 16, 15]);
    expect(new Set(SPELLS.map((e) => e.name)).size).toBe(SPELLS.length);
    expect(new Set(SPELLS.map((e) => e.nameEn)).size).toBe(SPELLS.length);
  });

  it('jeder Zauber steht auf mindestens einer Klassenliste, jede Liste kennt nur vorhandene', () => {
    const listed = new Set(Object.values(CLASS_SPELLS).flat());
    expect(SPELLS.map(spellKeyOf).filter((k) => !listed.has(k))).toEqual([]);
    expect([...listed].filter((k) => !srd(k))).toEqual([]);
  });

  it.each(SRD_SPELL_ROWS.map((r) => [r.key] as const))(
    '%s: Deutsch und Englisch ergeben dieselbe Wirkung',
    (key) => {
      expect(mechanics(localizeEntry(srd(key), 'en'))).toEqual(mechanics(srd(key)));
    },
  );

  it('liest Rettungswurf, Zustand, Dauer und Schadensart', () => {
    expect(item('shatter')).toMatchObject({
      save: { ability: 'con', half: true },
      damageType: 'thunder',
      roll: '3d8',
      scale: '1d8',
    });
    expect(item('fear').save).toEqual({
      ability: 'wis',
      half: false,
      condition: 'frightened',
      rounds: 10,
    });
    expect(item('hideous-laughter').save).toMatchObject({
      condition: 'prone',
      rounds: 10,
      repeat: true,
    });
    expect(item('black-tentacles').save).toEqual({
      ability: 'dex',
      half: false,
      condition: 'restrained',
    });
  });

  it('kein Rettungswurf, wo der Schaden nicht davon abhängt', () => {
    for (const key of ['heat-metal', 'contact-other-plane', 'ray-of-enfeeblement', 'contagion'])
      expect(item(key).save, key).toBeUndefined();
  });

  it('keine feste Schadensart, wo der Wirker sie wählt', () => {
    for (const key of ['fire-shield', 'glyph-of-warding', 'hunters-mark'])
      expect(item(key).damageType, key).toBeUndefined();
  });

  it('Zauberangriff ohne Schadenswurf bekommt trotzdem einen Angriffsknopf', () => {
    const rolls = characterQuickRolls({
      templateId: 'dnd5e',
      values: { class: 'Magier 5', slotMax2: 3 },
      items: [item('ray-of-enfeeblement'), item('acid-arrow')],
      quickRolls: [],
    });
    const spells = rolls.filter((q) => !q.label.startsWith('Waffenloser Schlag'));
    expect(spells.map((q) => q.label)).toEqual(['Schwächestrahl', 'Säurepfeil', 'Säurepfeil ⚔']);
    expect(rolls[0]).toMatchObject({ expression: 'd20+0', range: { normal: 18 } });
  });

  it('Namen lösen nur gewollte Sonderregeln aus', () => {
    const special = SRD_SPELL_ROWS.filter(
      (r) => buffForSpell(r.name) || summonForSpell('2014', r.name),
    );
    expect(special.map((r) => r.key)).toEqual(['feather-fall', 'hunters-mark']);
    expect(buffForSpell("Hunter's Mark")).toBe('huntersMark');
  });

  it('Erstellung und Aufstieg bieten die neuen Zauber nach Klasse an', () => {
    expect(classSpellOptions('2014', 'bard', 1).map(spellKeyOf)).toContain('hideous-laughter');
    expect(classSpellOptions('2014', 'cleric', 0).map(spellKeyOf)).toContain('spare-the-dying');
    expect(classSpellOptions('2014', 'fighter', 1)).toEqual([]);
    const ranger = levelUpSpellOptions('2014', 'ranger', 1).map(spellKeyOf);
    expect(ranger).toEqual(expect.arrayContaining(['hunters-mark', 'goodberry', 'fog-cloud']));
    expect(ranger).not.toContain('fireball');
  });
});
