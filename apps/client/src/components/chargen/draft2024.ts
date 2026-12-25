import {
  BOOST_POINTS,
  FEATS,
  INITIATE_CANTRIPS,
  INITIATE_LISTS,
  ORIGIN_FEAT_KEYS,
  LANGUAGE_2024_KEYS,
  SKILLED_COUNT,
  classSkillCount,
  classSkills2024,
  finalScores2024,
  boostValid,
  fromBook,
  givenSpells2024,
  grantedSkills2024,
  initiateOptions,
  languageCount,
  masteryCount,
  masteryOptions,
  spellCounts2024,
  spellKeyOf,
  srdBook,
  spellOptions2024,
  withNamesakes,
  type AsiAbility,
  type Chargen2024Choice,
  type ClassOptionKey,
  type FeatPick,
  type FightingStyle,
  type InitiateList,
  type Language2024,
  type OriginFeatKey,
  type Rulebook,
  type SkillKey,
  type WeaponKind,
} from '@vtt/shared';
import { abilitiesDone, baseScores, initialAbilities, type AbilityDraft } from './draft';

/** Entwurf der Erstellung nach 2024; `toChoice2024` macht daraus die Nachricht an den Server. */

export interface Draft2024 extends AbilityDraft {
  species: string;
  lineage: string | null;
  speciesSkill: SkillKey | null;
  speciesFeat: FeatPick;
  background: string;
  backgroundName: string;
  backgroundSkills: SkillKey[];
  backgroundFeat: FeatPick;
  boost: AsiAbility[];
  backgroundPack: 0 | 1;
  alignment: string;
  skills: SkillKey[];
  expertise: SkillKey[];
  languages: Language2024[];
  option: ClassOptionKey | null;
  style: FightingStyle;
  masteries: WeaponKind[];
  pack: number;
  cantrips: string[];
  spells: string[];
}

export const STEPS_2024 = [
  'class',
  'background',
  'species',
  'abilities',
  'skills',
  'equipment',
  'spells',
  'feats',
  'summary',
] as const;
export type Step2024 = (typeof STEPS_2024)[number];

export const initialDraft2024 = (): Draft2024 => ({
  ...initialAbilities('fighter'),
  species: 'human',
  lineage: null,
  speciesSkill: null,
  speciesFeat: { pick: 'alert' },
  background: 'soldier',
  backgroundName: '',
  backgroundSkills: [],
  backgroundFeat: { pick: 'savageAttacker' },
  boost: [],
  backgroundPack: 0,
  alignment: '',
  skills: [],
  expertise: [],
  languages: [],
  option: null,
  style: 'defense',
  masteries: [],
  pack: 0,
  cantrips: [],
  spells: [],
});

const keep = <T>(xs: readonly T[], ok: (x: T) => boolean, max: number) =>
  xs.filter(ok).slice(0, max);

/** Talente, die man mehrfach wählen darf. */
const REPEATABLE: readonly OriginFeatKey[] = ['magicInitiate', 'skilled'];

const caster = (d: Pick<Draft2024, 'cls'>, book: Rulebook) =>
  Boolean(fromBook(book.classes, d.cls).create2024.spellAbility);

/** Teil der Wahl, der die Zauberliste bestimmt. */
export const spellPart = (d: Draft2024) => ({
  cls: d.cls,
  species: d.species,
  ...(d.lineage ? { lineage: d.lineage } : {}),
  ...(d.option ? { option: d.option } : {}),
});

/** Fertigkeiten aus Hintergrund, Spezies und Klasse. */
export const chosenSkills = (d: Draft2024, book: Rulebook = srdBook()): SkillKey[] => [
  ...grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined }, book),
  ...d.skills,
];

export const featsOf = (d: Draft2024, book: Rulebook = srdBook()): FeatPick[] => [
  d.backgroundFeat,
  ...(fromBook(book.species2024, d.species).originFeat ? [d.speciesFeat] : []),
];

/** Fertigkeiten, die Expertise bekommen können: auch die aus „Begabt“. */
export const expertSkills = (d: Draft2024, book: Rulebook = srdBook()): SkillKey[] => [
  ...new Set([
    ...chosenSkills(d, book),
    ...featsOf(d, book).flatMap((f) => (f.pick === 'skilled' ? (f.skills ?? []) : [])),
  ]),
];

/** Zauber zur Wahl bei „Eingeweihter“: nichts, was schon anderswo gewählt oder geschenkt ist. */
export function featSpells(d: Draft2024, self: FeatPick, level: 0 | 1, book: Rulebook = srdBook()) {
  const others = featsOf(d, book).filter((f) => f !== self);
  const chosen = [
    ...givenSpells2024(spellPart(d), book),
    ...d.cantrips,
    ...d.spells,
    ...others.flatMap((f) => [...(f.cantrips ?? []), ...(f.spell ? [f.spell] : [])]),
  ];
  const taken = new Set(withNamesakes('2024', chosen, book.custom));
  return self.list
    ? initiateOptions('2024', self.list, level, [], book.custom).filter(
        (e) => !taken.has(spellKeyOf(e)),
      )
    : [];
}

/** Sind alle Einzelheiten des Talents gewählt? */
export function featDone(f: FeatPick): boolean {
  if (f.pick === 'magicInitiate')
    return Boolean(f.list && f.spell) && f.cantrips?.length === INITIATE_CANTRIPS;
  if (f.pick === 'skilled') return f.skills?.length === SKILLED_COUNT;
  if (f.pick === 'fightingStyle') return f.style !== undefined;
  return !FEATS[f.pick].abilities || f.ability !== undefined;
}

/** Nicht wiederholbare Talente des Hintergrunds stehen der Spezies nicht mehr offen. */
export const speciesFeats = (d: Draft2024): OriginFeatKey[] =>
  ORIGIN_FEAT_KEYS.filter((k) => REPEATABLE.includes(k) || k !== d.backgroundFeat.pick);

/** Zauberlisten, die das Talent des Hintergrunds nicht schon nutzt. */
export const speciesLists = (d: Draft2024): InitiateList[] =>
  INITIATE_LISTS.filter(
    (k) => d.backgroundFeat.pick !== 'magicInitiate' || k !== d.backgroundFeat.list,
  );

function cleanSpeciesFeat(d: Draft2024, book: Rulebook): FeatPick {
  const open = speciesFeats(d);
  const f = d.speciesFeat;
  if (!(open as string[]).includes(f.pick)) return { pick: open[0]! };
  if (f.list && !speciesLists(d).includes(f.list)) return { pick: f.pick };
  return cleanFeat(d, f, book);
}

/** Festes Talent des Hintergrunds einsetzen; gewählte Einzelheiten bleiben, wenn sie passen. */
function fixedFeat(d: Draft2024, book: Rulebook): FeatPick {
  const bg = fromBook(book.backgrounds2024, d.background);
  const pick: OriginFeatKey | null = bg.feat;
  if (!pick || (d.backgroundFeat.pick === pick && d.backgroundFeat.list === bg.list))
    return d.backgroundFeat;
  return { pick, ...(bg.list ? { list: bg.list } : {}) };
}

/** Einzelheiten eines Talents entfernen, die anderswo schon vergeben sind. */
function cleanFeat(d: Draft2024, f: FeatPick, book: Rulebook): FeatPick {
  if (f.pick === 'skilled') {
    const taken = chosenSkills(d, book);
    return { ...f, skills: keep(f.skills ?? [], (s) => !taken.includes(s), SKILLED_COUNT) };
  }
  if (f.pick !== 'magicInitiate') return f;
  const open = (level: 0 | 1) => featSpells(d, f, level, book).map(spellKeyOf);
  const { spell, ...rest } = f;
  return {
    ...rest,
    cantrips: keep(f.cantrips ?? [], (k) => open(0).includes(k), INITIATE_CANTRIPS),
    ...(spell && open(1).includes(spell) ? { spell } : {}),
  };
}

function cleanOrigin(d: Draft2024, book: Rulebook): Draft2024 {
  const sp = fromBook(book.species2024, d.species);
  const bg = fromBook(book.backgrounds2024, d.background);
  const lineage = d.lineage && sp.lineages?.[d.lineage] ? d.lineage : null;
  const given = [...(sp.skills ?? []), ...bg.skills];
  const backgroundSkills = keep(d.backgroundSkills, (s) => !given.includes(s), bg.freeSkills ?? 0);
  const taken = [...given, ...backgroundSkills];
  const maySkill =
    d.speciesSkill !== null &&
    sp.skill !== undefined &&
    (sp.skill === null || sp.skill.includes(d.speciesSkill)) &&
    !taken.includes(d.speciesSkill);
  return {
    ...d,
    lineage,
    backgroundSkills,
    speciesSkill: maySkill ? d.speciesSkill : null,
    backgroundFeat: fixedFeat(d, book),
    boost: keep(d.boost, (k) => bg.abilities.includes(k), BOOST_POINTS),
  };
}

function cleanClass(d: Draft2024, book: Rulebook): Draft2024 {
  const { create2024: cls } = fromBook(book.classes, d.cls);
  const granted = grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined }, book);
  const options = classSkills2024(d.cls, book);
  const skills = keep(
    d.skills,
    (s) => options.includes(s) && !granted.includes(s),
    classSkillCount(d.cls, granted, book),
  );
  const kinds = masteryOptions(d.cls, book);
  const next: Draft2024 = {
    ...d,
    skills,
    languages: d.languages.slice(0, languageCount(d.cls, book)),
    option: d.option && cls.options?.keys.includes(d.option) ? d.option : null,
    masteries: keep(d.masteries, (k) => kinds.includes(k), masteryCount(d.cls, book)),
    pack: Math.min(d.pack, cls.packs.length - 1),
  };
  const n = spellCounts2024(spellPart(next), book);
  const open = (level: 0 | 1) => spellOptions2024(spellPart(next), level, book).map(spellKeyOf);
  return {
    ...next,
    cantrips: keep(next.cantrips, (k) => open(0).includes(k), n.cantrips),
    spells: keep(next.spells, (k) => open(1).includes(k), n.spells),
  };
}

/** Inzwischen gelöschtes eigenes Material durch die Vorgabe ersetzen. */
function present(d: Draft2024, book: Rulebook): Draft2024 {
  const start = initialDraft2024();
  const { order } = start;
  return {
    ...d,
    ...(Object.hasOwn(book.classes, d.cls) ? {} : { cls: start.cls, order }),
    ...(Object.hasOwn(book.species2024, d.species) ? {} : { species: start.species }),
    ...(Object.hasOwn(book.backgrounds2024, d.background) ? {} : { background: start.background }),
  };
}

/** Wahl nach einer Änderung bereinigen (Doppelte, nicht mehr Passendes, Höchstzahlen). */
export function normalize2024(d: Draft2024, book: Rulebook = srdBook()): Draft2024 {
  const clean = cleanClass(cleanOrigin(present(d, book), book), book);
  const withBackground = { ...clean, backgroundFeat: cleanFeat(clean, clean.backgroundFeat, book) };
  const done = { ...withBackground, speciesFeat: cleanSpeciesFeat(withBackground, book) };
  const { expertise = 0 } = fromBook(book.classes, done.cls).create;
  // Zuletzt: Expertise darf auch auf Fertigkeiten aus „Begabt“ liegen.
  const expert = expertSkills(done, book);
  return { ...done, expertise: keep(done.expertise, (s) => expert.includes(s), expertise) };
}

/** Werte samt Hintergrund. */
export const boosted = (d: Draft2024) => finalScores2024({ scores: baseScores(d), boost: d.boost });

export const stepsFor2024 = (d: Draft2024, book: Rulebook = srdBook()): Step2024[] =>
  STEPS_2024.filter((s) => s !== 'spells' || caster(d, book));

function skillsDone(d: Draft2024, book: Rulebook): boolean {
  const { expertise = 0 } = fromBook(book.classes, d.cls).create;
  const granted = grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined }, book);
  return (
    d.skills.length === classSkillCount(d.cls, granted, book) &&
    d.expertise.length === expertise &&
    d.backgroundSkills.length === fromBook(book.backgrounds2024, d.background).freeSkills &&
    (fromBook(book.species2024, d.species).skill === undefined || d.speciesSkill !== null) &&
    d.languages.length === languageCount(d.cls, book)
  );
}

/** Ist der Schritt vollständig? Die Übersicht prüft der Bau selbst. */
export function stepDone2024(step: Step2024, d: Draft2024, book: Rulebook = srdBook()): boolean {
  switch (step) {
    case 'class':
      return !fromBook(book.classes, d.cls).create2024.options || d.option !== null;
    case 'background':
      return boostValid(d, book);
    case 'species':
      return !fromBook(book.species2024, d.species).lineages || d.lineage !== null;
    case 'abilities':
      return abilitiesDone(d);
    case 'skills':
      return skillsDone(d, book);
    case 'spells': {
      const n = spellCounts2024(spellPart(d), book);
      return d.cantrips.length === n.cantrips && d.spells.length === n.spells;
    }
    case 'feats':
      return featsOf(d, book).every(featDone);
    default:
      return true;
  }
}

export function toChoice2024(d: Draft2024, book: Rulebook = srdBook()): Chargen2024Choice {
  const sp = fromBook(book.species2024, d.species);
  const cls = fromBook(book.classes, d.cls).create2024;
  const name = d.backgroundName.trim();
  return {
    ...spellPart(d),
    ...(d.speciesSkill ? { speciesSkill: d.speciesSkill } : {}),
    ...(sp.originFeat ? { speciesFeat: d.speciesFeat } : {}),
    background: d.background,
    ...(d.background === 'custom' && name ? { backgroundName: name } : {}),
    ...(d.backgroundSkills.length ? { backgroundSkills: d.backgroundSkills } : {}),
    backgroundFeat: d.backgroundFeat,
    boost: d.boost,
    backgroundPack: d.backgroundPack,
    ...(d.alignment ? { alignment: d.alignment } : {}),
    method: d.method,
    scores: baseScores(d),
    skills: d.skills,
    ...(fromBook(book.classes, d.cls).create.expertise ? { expertise: d.expertise } : {}),
    languages: LANGUAGE_2024_KEYS.filter((k) => d.languages.includes(k)),
    ...(cls.style ? { style: d.style } : {}),
    masteries: d.masteries,
    pack: d.pack,
    cantrips: d.cantrips,
    spells: d.spells,
  };
}
