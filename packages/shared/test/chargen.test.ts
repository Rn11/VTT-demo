import { describe, expect, it } from 'vitest';
import {
  ABILITY_ROLL_EXPRESSION,
  CHARGEN_CLASSES,
  ChargenError,
  DND_CLASS_KEYS,
  SPECIES,
  SPECIES_KEYS,
  STANDARD_ARRAY,
  buildCharacter,
  classSkillOptions,
  classSpellOptions,
  elfCantripOptions,
  finalScores,
  grantedSkills,
  pointBuySpent,
  rollDice,
  scoresFromRoll,
  scoresValid,
  spellCounts,
  suggestScores,
  validateChoice,
  type ChargenChoice,
  type DndClassKey,
  type SpeciesKey,
} from '../src/index';

const keyOf = (id: string) => id.replace(/^srd-s-/, '');

/** Vollständige, gültige Wahl für jede Kombination (erste passende Optionen). */
function choiceFor(cls: DndClassKey, species: SpeciesKey): ChargenChoice {
  const sp = SPECIES[species];
  const base = {
    species,
    cls,
    background: 'acolyte' as const,
    method: 'standard' as const,
    scores: suggestScores(cls, STANDARD_ARRAY),
    pack: 0 as const,
    ...(sp.ancestry ? { ancestry: 'red' as const } : {}),
    ...(sp.freeBonus ? { speciesBonus: ['str' as const, 'dex' as const] } : {}),
    ...(sp.wizardCantrip ? { speciesCantrip: keyOf(elfCantripOptions('2014')[0]!.id) } : {}),
  };
  const speciesSkills = sp.freeSkills
    ? classSkillOptions('bard')
        .filter((s) => !grantedSkills({ ...base }).includes(s))
        .slice(0, sp.freeSkills)
    : undefined;
  const taken = grantedSkills({ ...base, speciesSkills });
  const skills = classSkillOptions(cls)
    .filter((s) => !taken.includes(s))
    .slice(0, CHARGEN_CLASSES[cls].skillCount);
  const n = spellCounts('2014', cls, finalScores(base));
  return {
    ...base,
    ...(speciesSkills ? { speciesSkills } : {}),
    skills,
    ...(CHARGEN_CLASSES[cls].expertise ? { expertise: skills.slice(0, 2) } : {}),
    cantrips: classSpellOptions('2014', cls, 0)
      .filter((e) => keyOf(e.id) !== base.speciesCantrip)
      .slice(0, n.cantrips)
      .map((e) => keyOf(e.id)),
    spells: classSpellOptions('2014', cls, 1)
      .slice(0, n.spells)
      .map((e) => keyOf(e.id)),
  };
}

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ChargenError ? err.code : 'other';
  }
  return null;
};

describe('Attributsmethoden', () => {
  it('Standardreihe nur als Vertauschung', () => {
    const s = suggestScores('wizard', STANDARD_ARRAY);
    expect(s).toMatchObject({ int: 15, con: 14, dex: 13 });
    expect(scoresValid('standard', s)).toBe(true);
    expect(scoresValid('standard', { ...s, str: 15 })).toBe(false);
  });

  it('Punktekauf: 27 Punkte, Werte 8–15', () => {
    const s = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
    expect(pointBuySpent(s)).toBe(27);
    expect(scoresValid('pointBuy', s)).toBe(true);
    expect(scoresValid('pointBuy', { ...s, int: 9 })).toBe(false);
    expect(scoresValid('pointBuy', { ...s, str: 16 })).toBe(false);
  });

  it('4W6-Wurf liefert sechs Werte (bester drei)', () => {
    let n = 0;
    const roll = rollDice(ABILITY_ROLL_EXPRESSION, () => (n++ % 6) + 1);
    const values = scoresFromRoll(roll);
    expect(values).toHaveLength(6);
    values.forEach((v) => expect(v).toBeGreaterThanOrEqual(3));
    values.forEach((v) => expect(v).toBeLessThanOrEqual(18));
    expect(scoresValid('roll', suggestScores('fighter', values))).toBe(true);
  });

  it('Volksboni, Halbelf frei, Obergrenze 20', () => {
    const scores = { str: 18, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    expect(finalScores({ species: 'halfOrc', scores }).str).toBe(20);
    expect(finalScores({ species: 'halfElf', speciesBonus: ['dex', 'con'], scores })).toMatchObject(
      { dex: 11, con: 11, cha: 12 },
    );
  });
});

describe('Bogen bauen', () => {
  it('jede Klasse mit jedem Volk ergibt einen gültigen Bogen', () => {
    for (const cls of DND_CLASS_KEYS)
      for (const species of SPECIES_KEYS) {
        const b = buildCharacter(choiceFor(cls, species));
        expect(Number(b.values['hpMax'])).toBeGreaterThan(0);
        expect(Number(b.values['ac'])).toBeGreaterThanOrEqual(10);
        expect(b.items.length).toBeGreaterThan(0);
      }
  });

  it('Kleriker bereitet WE-Mod + 1 Zauber vor, Zauberplätze Stufe 1', () => {
    const base = choiceFor('cleric', 'human');
    const c = { ...base, cantrips: ['sacred-flame', 'light', 'spare-the-dying'] };
    expect(c.spells).toHaveLength(4); // WE 15 + 1 = 16 → +3, +1
    const b = buildCharacter(c);
    expect(b.values).toMatchObject({ slotMax1: 2, slot1: 2, saveWis: 5 });
    expect(b.items.find((i) => i.name === 'Heilige Flamme')?.save?.ability).toBe('dex');
  });

  it('Schurke: Expertise verdoppelt Übung', () => {
    const c = choiceFor('rogue', 'human');
    const b = buildCharacter(c);
    const s = c.expertise![0]!;
    const plain = c.skills[2]!;
    expect(Number(b.values[s]) - Number(b.values[plain])).toBeGreaterThanOrEqual(1);
    expect(String(b.values['skills'])).toContain('Expertise');
  });

  it('Barbar ohne Rüstung: RK 10 + GE + KO', () => {
    const b = buildCharacter(choiceFor('barbarian', 'human'));
    const mod = (k: string) => Math.floor((Number(b.values[k]) - 10) / 2);
    expect(b.values['ac']).toBe(10 + mod('dex') + mod('con'));
  });

  it('Drachenblut: Odemwaffe und Resistenz der Abstammung', () => {
    const b = buildCharacter(choiceFor('fighter', 'dragonborn'), 'en');
    expect(b.values['dmgResist']).toBe('fire');
    const breath = b.items.find((i) => i.name === 'Breath Weapon');
    expect(breath).toMatchObject({ roll: '2d6', damageType: 'fire', uses: 1 });
  });
});

describe('Prüfung', () => {
  it('meldet unvollständige oder doppelte Wahl', () => {
    const c = choiceFor('fighter', 'human');
    expect(codeOf(() => validateChoice(c))).toBeNull();
    expect(codeOf(() => validateChoice({ ...c, skills: [c.skills[0]!] }))).toBe('chargenSkills');
    expect(codeOf(() => validateChoice({ ...c, skills: ['insight', c.skills[1]!] }))).toBe(
      'chargenSkills',
    );
    expect(codeOf(() => validateChoice({ ...c, ancestry: 'red' }))).toBe('chargenChoice');
    expect(codeOf(() => validateChoice({ ...c, cantrips: ['fire-bolt'] }))).toBe('chargenSpells');
    const he = choiceFor('fighter', 'halfElf');
    expect(codeOf(() => validateChoice({ ...he, speciesBonus: ['cha', 'str'] }))).toBe(
      'chargenChoice',
    );
    const w = choiceFor('wizard', 'human');
    expect(
      codeOf(() => validateChoice({ ...w, spells: ['cure-wounds', ...w.spells.slice(1)] })),
    ).toBe('chargenSpells');
  });
});
