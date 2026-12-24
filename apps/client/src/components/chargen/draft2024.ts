import {
  BACKGROUNDS_2024,
  BOOST_POINTS,
  CHARGEN_CLASSES,
  CHARGEN_CLASSES_2024,
  FEATS,
  INITIATE_CANTRIPS,
  INITIATE_LISTS,
  ORIGIN_FEAT_KEYS,
  LANGUAGE_2024_KEYS,
  SKILLED_COUNT,
  SPECIES_2024,
  classSkills2024,
  finalScores2024,
  boostValid,
  givenSpells2024,
  grantedSkills2024,
  initiateOptions,
  languageCount,
  lineagesOf,
  masteryCount,
  masteryOptions,
  spellCounts2024,
  spellKeyOf,
  spellOptions2024,
  type AsiAbility,
  type Background2024Key,
  type Chargen2024Choice,
  type ClassOptionKey,
  type FeatPick,
  type FightingStyle,
  type InitiateList,
  type Language2024,
  type OriginFeatKey,
  type SkillKey,
  type Species2024Key,
  type WeaponKind,
} from '@vtt/shared';
import { abilitiesDone, baseScores, initialAbilities, type AbilityDraft } from './draft';

/** Entwurf der Erstellung nach 2024; `toChoice2024` macht daraus die Nachricht an den Server. */

export interface Draft2024 extends AbilityDraft {
  species: Species2024Key;
  lineage: string | null;
  speciesSkill: SkillKey | null;
  speciesFeat: FeatPick;
  background: Background2024Key;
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

const caster = (d: Pick<Draft2024, 'cls'>) => Boolean(CHARGEN_CLASSES_2024[d.cls].spellAbility);

/** Teil der Wahl, der die Zauberliste bestimmt. */
export const spellPart = (d: Draft2024) => ({
  cls: d.cls,
  species: d.species,
  ...(d.lineage ? { lineage: d.lineage } : {}),
  ...(d.option ? { option: d.option } : {}),
});

/** Fertigkeiten aus Hintergrund, Spezies und Klasse. */
export const chosenSkills = (d: Draft2024): SkillKey[] => [
  ...grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined }),
  ...d.skills,
];

export const featsOf = (d: Draft2024): FeatPick[] => [
  d.backgroundFeat,
  ...(SPECIES_2024[d.species].originFeat ? [d.speciesFeat] : []),
];

/** Zauber zur Wahl bei „Eingeweihter“: nichts, was schon anderswo gewählt oder geschenkt ist. */
export function featSpells(d: Draft2024, self: FeatPick, level: 0 | 1) {
  const others = featsOf(d).filter((f) => f !== self);
  const taken = new Set([
    ...givenSpells2024(spellPart(d)),
    ...d.cantrips,
    ...d.spells,
    ...others.flatMap((f) => [...(f.cantrips ?? []), ...(f.spell ? [f.spell] : [])]),
  ]);
  return self.list
    ? initiateOptions('2024', self.list, level).filter((e) => !taken.has(spellKeyOf(e)))
    : [];
}

/** Sind alle Einzelheiten des Talents gewählt? */
export function featDone(f: FeatPick): boolean {
  if (f.pick === 'magicInitiate')
    return Boolean(f.list && f.spell) && f.cantrips?.length === INITIATE_CANTRIPS;
  if (f.pick === 'skilled') return f.skills?.length === SKILLED_COUNT;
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

function cleanSpeciesFeat(d: Draft2024): FeatPick {
  const open = speciesFeats(d);
  const f = d.speciesFeat;
  if (!(open as string[]).includes(f.pick)) return { pick: open[0]! };
  if (f.list && !speciesLists(d).includes(f.list)) return { pick: f.pick };
  return cleanFeat(d, f);
}

/** Festes Talent des Hintergrunds einsetzen; gewählte Einzelheiten bleiben, wenn sie passen. */
function fixedFeat(d: Draft2024): FeatPick {
  const bg = BACKGROUNDS_2024[d.background];
  const pick: OriginFeatKey | null = bg.feat;
  if (!pick || (d.backgroundFeat.pick === pick && d.backgroundFeat.list === bg.list))
    return d.backgroundFeat;
  return { pick, ...(bg.list ? { list: bg.list } : {}) };
}

/** Einzelheiten eines Talents entfernen, die anderswo schon vergeben sind. */
function cleanFeat(d: Draft2024, f: FeatPick): FeatPick {
  if (f.pick === 'skilled') {
    const taken = chosenSkills(d);
    return { ...f, skills: keep(f.skills ?? [], (s) => !taken.includes(s), SKILLED_COUNT) };
  }
  if (f.pick !== 'magicInitiate') return f;
  const open = (level: 0 | 1) => featSpells(d, f, level).map(spellKeyOf);
  const { spell, ...rest } = f;
  return {
    ...rest,
    cantrips: keep(f.cantrips ?? [], (k) => open(0).includes(k), INITIATE_CANTRIPS),
    ...(spell && open(1).includes(spell) ? { spell } : {}),
  };
}

function cleanOrigin(d: Draft2024): Draft2024 {
  const sp = SPECIES_2024[d.species];
  const bg = BACKGROUNDS_2024[d.background];
  const lineage = d.lineage && lineagesOf(d.species)[d.lineage] ? d.lineage : null;
  const backgroundSkills = bg.freeSkills ? d.backgroundSkills : [];
  const taken = [...bg.skills, ...backgroundSkills];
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
    backgroundFeat: fixedFeat(d),
    boost: keep(d.boost, (k) => bg.abilities.includes(k), BOOST_POINTS),
  };
}

function cleanClass(d: Draft2024): Draft2024 {
  const cls = CHARGEN_CLASSES_2024[d.cls];
  const { skillCount, expertise = 0 } = CHARGEN_CLASSES[d.cls];
  const granted = grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined });
  const options = classSkills2024(d.cls);
  const skills = keep(d.skills, (s) => options.includes(s) && !granted.includes(s), skillCount);
  const kinds = masteryOptions(d.cls);
  const next: Draft2024 = {
    ...d,
    skills,
    expertise: keep(d.expertise, (s) => [...granted, ...skills].includes(s), expertise),
    languages: d.languages.slice(0, languageCount(d.cls)),
    option: d.option && cls.options?.keys.includes(d.option) ? d.option : null,
    masteries: keep(d.masteries, (k) => kinds.includes(k), masteryCount(d.cls)),
    pack: Math.min(d.pack, cls.packs.length - 1),
  };
  const n = spellCounts2024(spellPart(next));
  const open = (level: 0 | 1) => spellOptions2024(spellPart(next), level).map(spellKeyOf);
  return {
    ...next,
    cantrips: keep(next.cantrips, (k) => open(0).includes(k), n.cantrips),
    spells: keep(next.spells, (k) => open(1).includes(k), n.spells),
  };
}

/** Wahl nach einer Änderung bereinigen (Doppelte, nicht mehr Passendes, Höchstzahlen). */
export function normalize2024(d: Draft2024): Draft2024 {
  const clean = cleanClass(cleanOrigin(d));
  const withBackground = { ...clean, backgroundFeat: cleanFeat(clean, clean.backgroundFeat) };
  return { ...withBackground, speciesFeat: cleanSpeciesFeat(withBackground) };
}

/** Werte samt Hintergrund. */
export const boosted = (d: Draft2024) => finalScores2024({ scores: baseScores(d), boost: d.boost });

export const stepsFor2024 = (d: Draft2024): Step2024[] =>
  STEPS_2024.filter((s) => s !== 'spells' || caster(d));

function skillsDone(d: Draft2024): boolean {
  const { skillCount, expertise = 0 } = CHARGEN_CLASSES[d.cls];
  return (
    d.skills.length === skillCount &&
    d.expertise.length === expertise &&
    d.backgroundSkills.length === BACKGROUNDS_2024[d.background].freeSkills &&
    (SPECIES_2024[d.species].skill === undefined || d.speciesSkill !== null) &&
    d.languages.length === languageCount(d.cls)
  );
}

/** Ist der Schritt vollständig? Die Übersicht prüft der Bau selbst. */
export function stepDone2024(step: Step2024, d: Draft2024): boolean {
  switch (step) {
    case 'class':
      return !CHARGEN_CLASSES_2024[d.cls].options || d.option !== null;
    case 'background':
      return boostValid(d);
    case 'species':
      return !SPECIES_2024[d.species].lineages || d.lineage !== null;
    case 'abilities':
      return abilitiesDone(d);
    case 'skills':
      return skillsDone(d);
    case 'spells': {
      const n = spellCounts2024(spellPart(d));
      return d.cantrips.length === n.cantrips && d.spells.length === n.spells;
    }
    case 'feats':
      return featsOf(d).every(featDone);
    default:
      return true;
  }
}

export function toChoice2024(d: Draft2024): Chargen2024Choice {
  const sp = SPECIES_2024[d.species];
  const cls = CHARGEN_CLASSES_2024[d.cls];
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
    ...(CHARGEN_CLASSES[d.cls].expertise ? { expertise: d.expertise } : {}),
    languages: LANGUAGE_2024_KEYS.filter((k) => d.languages.includes(k)),
    ...(cls.style ? { style: d.style } : {}),
    masteries: d.masteries,
    pack: d.pack,
    cantrips: d.cantrips,
    spells: d.spells,
  };
}
