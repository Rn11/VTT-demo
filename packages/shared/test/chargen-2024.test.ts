import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_2024_KEYS,
  BACKGROUNDS_2024,
  CHARGEN_CLASSES,
  CHARGEN_CLASSES_2024,
  ChargenError,
  DND_CLASS_KEYS,
  GEAR,
  LANGUAGE_2024_KEYS,
  SKILL_KEYS,
  SPECIES_2024,
  SPECIES_2024_KEYS,
  buildCharacter2024,
  chargen2024Schema,
  classSkills2024,
  featOptions,
  grantedSkills2024,
  initiateOptions,
  languageCount,
  lineagesOf,
  masteryCount,
  masteryOptions,
  spellCounts2024,
  spellKeyOf,
  spellOptions2024,
  srdEntry,
  srdKeyOf,
  suggestScores,
  type Chargen2024Choice,
  type Species2024Key,
  type DndClassKey,
  type Background2024Key,
  type FeatPick,
} from '../src';

const fighter: Chargen2024Choice = {
  species: 'orc',
  cls: 'fighter',
  background: 'soldier',
  backgroundFeat: { pick: 'savageAttacker' },
  boost: ['str', 'str', 'con'],
  backgroundPack: 0,
  method: 'standard',
  scores: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  skills: ['perception', 'survival'],
  languages: ['orc', 'dwarvish'],
  style: 'defense',
  masteries: ['greatsword', 'flail', 'javelin'],
  pack: 0,
  cantrips: [],
  spells: [],
};

/** Gültige Wahl für jede Klasse, Spezies und jeden Hintergrund. */
function choiceFor(
  cls: DndClassKey,
  species: Species2024Key,
  background: Background2024Key,
  lineage = Object.keys(lineagesOf(species))[0],
): Chargen2024Choice {
  const sp = SPECIES_2024[species];
  const bg = BACKGROUNDS_2024[background];
  const data = CHARGEN_CLASSES_2024[cls];
  const speciesSkill =
    sp.skill === undefined ? undefined : (sp.skill?.[0] ?? ('animalHandling' as const));
  const taken = new Set([...bg.skills, ...(speciesSkill ? [speciesSkill] : [])]);
  const free = SKILL_KEYS.filter((s) => !taken.has(s));
  const backgroundSkills = free.slice(-bg.freeSkills || free.length);
  backgroundSkills.forEach((s) => taken.add(s));
  const skills = classSkills2024(cls)
    .filter((s) => !taken.has(s))
    .slice(0, CHARGEN_CLASSES[cls].skillCount);
  const option = data.options?.keys[0];
  const part = { cls, species, option, ...(lineage ? { lineage } : {}) };
  const counts = spellCounts2024(part);
  const cantrips = spellOptions2024(part, 0).map(spellKeyOf).slice(0, counts.cantrips);
  const spells = spellOptions2024(part, 1).map(spellKeyOf).slice(0, counts.spells);
  const feat = (): FeatPick => {
    if (bg.feat !== 'magicInitiate') return { pick: bg.feat ?? 'savageAttacker' };
    const have = [
      ...cantrips,
      ...spells,
      ...(lineage ? (lineagesOf(species)[lineage]!.cantrips ?? []) : []),
    ];
    const pick = (level: 0 | 1) =>
      initiateOptions('2024', bg.list!, level)
        .map(spellKeyOf)
        .filter((k) => !have.includes(k) && k !== 'speak-with-animals');
    return {
      pick: 'magicInitiate',
      list: bg.list,
      cantrips: pick(0).slice(0, 2),
      spell: pick(1).at(-1),
    };
  };
  return {
    ...part,
    background,
    backgroundFeat: feat(),
    boost: [bg.abilities[0]!, bg.abilities[1]!, bg.abilities[2]!],
    ...(bg.freeSkills ? { backgroundSkills } : {}),
    ...(speciesSkill ? { speciesSkill } : {}),
    ...(sp.originFeat ? { speciesFeat: { pick: 'alert' } } : {}),
    backgroundPack: 1,
    method: 'standard',
    scores: suggestScores(cls, [15, 14, 13, 12, 10, 8]),
    skills,
    ...(CHARGEN_CLASSES[cls].expertise ? { expertise: skills.slice(0, 2) } : {}),
    languages: LANGUAGE_2024_KEYS.slice(0, languageCount(cls)),
    ...(data.style ? { style: 'archery' as const } : {}),
    masteries: masteryOptions(cls).slice(0, masteryCount(cls)),
    pack: 0,
    cantrips,
    spells,
  };
}

const code = (c: Chargen2024Choice): string => {
  try {
    buildCharacter2024(c);
    return 'ok';
  } catch (err) {
    if (err instanceof ChargenError) return err.code;
    throw err;
  }
};

describe('Erstellung 2024: Daten', () => {
  it('jede Ausrüstung und jeder Zauber steht im Kompendium oder in GEAR', () => {
    const rows = [
      ...DND_CLASS_KEYS.flatMap((k) => CHARGEN_CLASSES_2024[k].packs.flatMap((p) => p.items)),
      ...BACKGROUND_2024_KEYS.flatMap((k) => BACKGROUNDS_2024[k].items),
    ];
    expect(rows.filter(([k]) => !srdEntry('i', k, '2024') && !GEAR[k])).toEqual([]);
    const spells = SPECIES_2024_KEYS.flatMap((k) =>
      Object.values(lineagesOf(k)).flatMap((l) => [
        ...(l.cantrips ?? []),
        ...(l.spells ?? []).map(([, s]) => s),
      ]),
    );
    expect(spells.filter((k) => !srdEntry('s', k, '2024'))).toEqual([]);
  });
});

describe('Erstellung 2024: Bogen', () => {
  it('Kämpfer: Punkte vom Hintergrund, Talent, Beherrschungen, Kampfstil, Merker', () => {
    const { values, items } = buildCharacter2024(fighter);
    expect(values).toMatchObject({
      rulesEdition: '2024',
      class: 'Kämpfer 1',
      species: 'Ork',
      background: 'Soldat',
      str: 17,
      con: 15,
      saveStr: 5,
      athletics: 5,
      darkvision: 36,
      hpMax: 12,
      gold: 18,
      mastery1: 'greatsword',
      mastery3: 'javelin',
      fightingStyle1: 'defense',
      ac: 17,
      languages: 'Gemeinsprache, Orkisch, Zwergisch',
    });
    expect(String(values['features'])).toContain('Wilder Angreifer: ');
    const uses = (re: RegExp) => items.find((it) => re.test(it.name))?.usesMax;
    expect(uses(/^Durchatmen/)).toBe(2);
    expect(uses(/^Adrenalinrausch/)).toBe(2);
    expect(uses(/^Durchhaltevermögen/)).toBe(1);
  });

  it('Magier: 6 Zauber im Buch, Tricks, Eingeweihter mit freiem Einsatz', () => {
    const { values, items } = buildCharacter2024(choiceFor('wizard', 'elf', 'sage', 'highElf'));
    const spells = items.filter((it) => (it.level ?? 0) === 1);
    expect(spells).toHaveLength(7);
    expect(spells.filter((it) => it.alwaysPrepared)).toMatchObject([{ uses: 1, usesMax: 1 }]);
    // 3 Klasse + 1 Hochelf + 2 Talent
    expect(items.filter((it) => it.level === 0)).toHaveLength(6);
    expect(values).toMatchObject({ slotMax1: 2, species: 'Elf (Hochelf)', darkvision: 18 });
  });

  it('Waldläufer zaubert ab Stufe 1 und hat das Zeichen des Jägers immer bereit', () => {
    const { values, items } = buildCharacter2024(choiceFor('ranger', 'human', 'soldier'), 'en');
    expect(values['slotMax1']).toBe(2);
    const mark = items.find((it) => it.name === "Hunter's Mark");
    expect(mark).toMatchObject({ alwaysPrepared: true, uses: 2 });
  });

  it('Wachsam rechnet den Übungsbonus in die Initiative', () => {
    const c = choiceFor('rogue', 'dwarf', 'criminal');
    const { values } = buildCharacter2024(c);
    expect(values).toMatchObject({ init: 5, initProf: true, hpMax: 8 + 2 + 1 });
    expect(String(values['languages'])).toContain('Diebessprache');
  });

  it('Begabt bringt drei Fertigkeiten, Expertise darf darauf liegen', () => {
    const base = choiceFor('rogue', 'orc', 'custom');
    const taken = [...grantedSkills2024(base), ...base.skills];
    const extra = SKILL_KEYS.filter((s) => !taken.includes(s)).slice(0, 3);
    const c = {
      ...base,
      backgroundFeat: { pick: 'skilled' as const, skills: extra },
      expertise: [extra[0]!, base.skills[0]!],
    };
    const { values } = buildCharacter2024(c);
    expect(extra.every((s) => typeof values[s] === 'number')).toBe(true);
    expect(String(values['skills'])).toContain('(Expertise)');
    expect(code({ ...c, backgroundFeat: { pick: 'skilled', skills: taken.slice(0, 3) } })).toBe(
      'chargenSkills',
    );
  });

  const all = DND_CLASS_KEYS.flatMap((cls) =>
    SPECIES_2024_KEYS.map((sp, i) => [cls, sp, BACKGROUND_2024_KEYS[i % 5]!] as const),
  ).filter(([, sp, bg]) => !(sp === 'human' && bg === 'criminal'));
  it.each(all)('%s, %s, %s baut in beiden Sprachen', (cls, sp, bg) => {
    const lineages = Object.keys(lineagesOf(sp));
    for (const lineage of lineages.length ? lineages : [undefined]) {
      const c = chargen2024Schema.parse(choiceFor(cls, sp, bg, lineage));
      const de = buildCharacter2024(c, 'de');
      const en = buildCharacter2024(c, 'en');
      expect(de.items).toHaveLength(en.items.length);
      const names = de.items.filter((it) => it.level !== undefined).map((it) => it.name);
      expect(new Set(names).size).toBe(names.length);
      expect(de.values['ac']).toBe(en.values['ac']);
    }
  });
});

describe('Erstellung 2024: Prüfung', () => {
  const wizard = choiceFor('wizard', 'elf', 'sage', 'drow');
  it.each<[string, Partial<Chargen2024Choice>, string]>([
    ['dreimal dasselbe Attribut', { boost: ['str', 'str', 'str'] }, 'chargenChoice'],
    ['Attribut nicht vom Hintergrund', { boost: ['str', 'str', 'cha'] }, 'chargenChoice'],
    ['fremdes Talent', { backgroundFeat: { pick: 'alert' } }, 'chargenChoice'],
    ['Abstammung ohne Spezies', { lineage: 'drow' }, 'chargenChoice'],
    ['geerbter Schlüssel', { species: 'elf', lineage: 'toString' }, 'chargenChoice'],
    ['Talent nur für Menschen', { speciesFeat: { pick: 'alert' } }, 'chargenChoice'],
    ['kein Kampfstil', { style: undefined }, 'chargenChoice'],
    ['zu viele Beherrschungen', { masteries: ['club', 'dart', 'mace', 'pike'] }, 'chargenChoice'],
    ['Sprache doppelt', { languages: ['orc', 'orc'] }, 'chargenChoice'],
    ['Paket fehlt', { pack: 3 }, 'chargenChoice'],
    ['Werte', { scores: { ...fighter.scores, str: 16 } }, 'chargenScores'],
    ['Fertigkeit doppelt', { skills: ['athletics', 'perception'] }, 'chargenSkills'],
    ['Zauber ohne Zauberer', { spells: ['magic-missile'] }, 'chargenSpells'],
  ])('%s', (_, patch, want) => {
    expect(code({ ...fighter, ...patch })).toBe(want);
  });

  it('Eingeweihter: Liste des Hintergrunds, Grad und Zahl stimmen', () => {
    expect(code(wizard)).toBe('ok');
    const f = wizard.backgroundFeat;
    expect(code({ ...wizard, backgroundFeat: { ...f, list: 'druid' } })).toBe('chargenChoice');
    expect(code({ ...wizard, backgroundFeat: { ...f, cantrips: [f.cantrips![0]!] } })).toBe(
      'chargenSpells',
    );
    expect(code({ ...wizard, backgroundFeat: { ...f, spell: 'fireball' } })).toBe('chargenSpells');
    expect(code({ ...wizard, backgroundFeat: { ...f, spell: wizard.spells[0]! } })).toBe(
      'chargenSpells',
    );
  });

  it('ein Talent nicht doppelt', () => {
    const c = choiceFor('fighter', 'human', 'criminal');
    expect(code(c)).toBe('chargenChoice');
    expect(featOptions({ features: 'Wachsam: x' }, false, false)).not.toContain('alert');
    expect(featOptions({ features: 'Kämpfer 4: Alert, Rage' }, false, false)).not.toContain(
      'alert',
    );
  });

  it('geschenkte Zauber stehen nicht zur Wahl', () => {
    const keys = spellOptions2024({ cls: 'wizard', species: 'elf', lineage: 'highElf' }, 0).map(
      (e) => srdKeyOf(e.id),
    );
    expect(keys).not.toContain('prestidigitation');
    expect(spellCounts2024({ cls: 'cleric', option: 'thaumaturge' }).cantrips).toBe(4);
  });
});

describe('Prüfung der Talente', () => {
  const code = (c: Chargen2024Choice) => {
    try {
      buildCharacter2024(c);
      return 'ok';
    } catch (err) {
      return err instanceof ChargenError ? err.code : String(err);
    }
  };

  it('Fertigkeiten an einem anderen Talent als „Begabt“ zählen nicht', () => {
    const rogue = choiceFor('rogue', 'orc', 'soldier');
    const backgroundFeat: FeatPick = { pick: 'savageAttacker', skills: ['religion'] };
    const expertise = [rogue.skills[0]!, 'religion' as const];
    expect(code(rogue)).toBe('ok');
    expect(code({ ...rogue, backgroundFeat, expertise })).toBe('chargenSkills');
  });

  it('Eingeweihter der Magie nicht zweimal mit derselben Liste', () => {
    const c = choiceFor('fighter', 'human', 'sage');
    expect(code({ ...c, speciesFeat: c.backgroundFeat })).toBe('chargenChoice');
  });
});
