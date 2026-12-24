import { z } from 'zod';
import { computeAc } from './armor';
import { levelCasterItems } from './caster-features';
import {
  ABILITY_METHODS,
  CHARGEN_LEVEL,
  ChargenError,
  SCORE_CAP,
  equipFirst,
  firstSlots,
  gearItems,
  oneLine,
  scoresSchema,
  scoresValid,
  type BuiltCharacter,
  type Scores,
} from './chargen';
import {
  BACKGROUNDS_2024,
  BACKGROUND_2024_KEYS,
  BACKGROUND_GOLD,
  CHARGEN_CLASSES_2024,
  CLASS_OPTIONS,
  CLASS_OPTION_KEYS,
  COMMON,
  LANGUAGES_2024,
  LANGUAGE_2024_KEYS,
} from './chargen-2024-data';
import {
  CHARGEN_CLASSES,
  SAVE_FIELD,
  SKILL_ABILITY,
  SKILL_KEYS,
  SKILL_NAMES,
  type ClassFeature,
  type SkillKey,
} from './chargen-data';
import { countedItem, levelFeatureItems } from './class-features';
import type { CompendiumEntry } from './compendium';
import { srdEntry } from './compendium-i18n';
import { SHEET_EDITION_KEY, type Edition } from './edition';
import {
  FEATS,
  FeatError,
  ORIGIN_FEAT_KEYS,
  applyFeat,
  featPickSchema,
  freeSpell,
  type FeatPick,
} from './feats-2024';
import { FIGHTING_STYLES, STYLE_KEYS } from './fighting-styles';
import {
  DND_CLASSES,
  DND_CLASS_KEYS,
  WIZARD_FIRST,
  cantripCount,
  classFeatures,
  spellItem,
  spellKeyOf,
  type DndClassKey,
  type Name,
} from './levelup';
import { PREPARED_2024 } from './levelup-spells';
import { alwaysPreparedKeys, freeCasts } from './domain-spells';
import { abilityModifier } from './sheets';
import {
  SPECIES_2024,
  SPECIES_2024_KEYS,
  lineagesOf,
  resistText,
  speciesItems,
  speciesLabel2024,
} from './species-2024';
import { classSpells } from './spell-classes-2024';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';
import type { Character, SheetItem } from './types';
import {
  MASTERY_KEYS,
  WEAPON_KINDS,
  masteryChoices,
  masterySlots,
  type WeaponKind,
} from './weapon-mastery';

export * from './chargen-2024-data';

/**
 * Geführte Erstellung D&D 5e nach SRD 5.2.1 (Regelstand 2024, Stufe 1): Der Hintergrund bringt
 * Attributspunkte und Herkunftstalent, die Klasse Waffenbeherrschung und vorbereitete Zauber.
 * Prüfen und Bauen wie `chargen.ts`: Der Server ruft `buildCharacter2024`, der Client zeigt damit
 * die Vorschau.
 */

const RULES: Edition = '2024';
const PROF = 2;
export const BOOST_POINTS = 3;
const BOOST_MAX = 2;
export const LANGUAGE_COUNT = 2;
const LINEAGE_MAX = 24;
const SPELL_KEY_MAX = 64;
const PACKS_MAX = 2;

type Lang = 'de' | 'en';
type Values = Character['values'];

const spellList = (max: number) => z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(max);
const weaponKinds = Object.keys(WEAPON_KINDS) as [WeaponKind, ...WeaponKind[]];

export const chargen2024Schema = z.object({
  species: z.enum(SPECIES_2024_KEYS),
  /** Abstammung (Drachenblütiger, Elf, Gnom, Goliath, Tiefling). */
  lineage: z.string().min(1).max(LINEAGE_MAX).optional(),
  speciesSkill: z.enum(SKILL_KEYS).optional(),
  /** Mensch: Herkunftstalent. */
  speciesFeat: featPickSchema.optional(),
  cls: z.enum(DND_CLASS_KEYS),
  background: z.enum(BACKGROUND_2024_KEYS),
  backgroundName: oneLine.optional(),
  backgroundSkills: z.array(z.enum(SKILL_KEYS)).max(2).optional(),
  backgroundFeat: featPickSchema,
  /** Drei Punkte: +2/+1 oder +1/+1/+1. */
  boost: z.array(z.enum(ASI_ABILITIES)).length(BOOST_POINTS),
  /** 0 = Ausrüstung, 1 = Gold. */
  backgroundPack: z.union([z.literal(0), z.literal(1)]),
  alignment: oneLine.optional(),
  method: z.enum(ABILITY_METHODS),
  scores: scoresSchema,
  skills: z.array(z.enum(SKILL_KEYS)).max(4),
  expertise: z.array(z.enum(SKILL_KEYS)).max(2).optional(),
  languages: z.array(z.enum(LANGUAGE_2024_KEYS)).max(LANGUAGE_COUNT + 1),
  /** Göttliche/Urtümliche Ordnung, Anrufung. */
  option: z.enum(CLASS_OPTION_KEYS).optional(),
  style: z.enum(FIGHTING_STYLES).optional(),
  masteries: z.array(z.enum(weaponKinds)).max(MASTERY_KEYS.length),
  pack: z.number().int().min(0).max(PACKS_MAX),
  cantrips: spellList(5),
  spells: spellList(WIZARD_FIRST),
});
export type Chargen2024Choice = z.infer<typeof chargen2024Schema>;

export const chargen2024Messages = [
  /** Fertigen Stufe-1-Bogen nach 2024 anlegen; nur in Abenteuern mit diesem Regelstand. */
  z.object({
    type: z.literal('character.build2024'),
    name: z.string().trim().min(1).max(120),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: chargen2024Schema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const distinct = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;
const need = (ok: boolean, code: ChargenError['code'] = 'chargenChoice') => {
  if (!ok) throw new ChargenError(code);
};

// ---- Attribute ----

/** Passt die Verteilung der drei Punkte zum Hintergrund? */
export const boostValid = (
  c: Pick<Chargen2024Choice, 'background'> & { boost: readonly AsiAbility[] },
): boolean =>
  c.boost.length === BOOST_POINTS &&
  c.boost.every((k) => BACKGROUNDS_2024[c.background].abilities.includes(k)) &&
  ASI_ABILITIES.every((k) => c.boost.filter((x) => x === k).length <= BOOST_MAX);

/** Werte samt Punkten des Hintergrunds (höchstens 20). */
export const finalScores2024 = (c: { scores: Scores; boost: readonly AsiAbility[] }): Scores =>
  Object.fromEntries(
    ASI_ABILITIES.map((k) => [
      k,
      Math.min(SCORE_CAP, c.scores[k] + c.boost.filter((x) => x === k).length),
    ]),
  ) as Scores;

// ---- Fertigkeiten, Sprachen, Zauber, Waffen ----

export const classSkills2024 = (cls: DndClassKey): readonly SkillKey[] =>
  CHARGEN_CLASSES_2024[cls].skills ?? SKILL_KEYS;

/** Fertigkeiten aus Hintergrund und Spezies (ohne Talente). */
export const grantedSkills2024 = (
  c: Pick<Chargen2024Choice, 'background' | 'backgroundSkills' | 'speciesSkill'>,
): SkillKey[] => [
  ...BACKGROUNDS_2024[c.background].skills,
  ...(c.backgroundSkills ?? []),
  ...(c.speciesSkill ? [c.speciesSkill] : []),
];

export const languageCount = (cls: DndClassKey): number =>
  LANGUAGE_COUNT + (CHARGEN_CLASSES_2024[cls].moreLanguages ?? 0);

type SpellChoice = Pick<Chargen2024Choice, 'species' | 'lineage' | 'cls' | 'option'>;

/** Zaubertricks und Zauber, die auf Stufe 1 zu wählen sind (Magier: ins Zauberbuch). */
export function spellCounts2024(c: Pick<Chargen2024Choice, 'cls' | 'option'>): {
  cantrips: number;
  spells: number;
} {
  if (!CHARGEN_CLASSES_2024[c.cls].spellAbility) return { cantrips: 0, spells: 0 };
  const extra = c.option ? (CLASS_OPTIONS[c.option].cantrips ?? 0) : 0;
  return {
    cantrips: cantripCount(c.cls, CHARGEN_LEVEL) + extra,
    spells: c.cls === 'wizard' ? WIZARD_FIRST : (PREPARED_2024[c.cls]?.[0] ?? 0),
  };
}

/** Zauber, die Spezies und Klasse ohnehin mitbringen. */
export function givenSpells2024(c: SpellChoice): string[] {
  const lineage = c.lineage ? lineagesOf(c.species)[c.lineage] : undefined;
  return [
    ...(lineage?.cantrips ?? []),
    ...(lineage?.spells ?? []).filter(([l]) => l <= CHARGEN_LEVEL).map(([, k]) => k),
    ...alwaysPreparedKeys(RULES, c.cls, CHARGEN_LEVEL, false),
  ];
}

/** Zauber der Klassenliste (Grad 0 oder 1) ohne die geschenkten. */
export function spellOptions2024(c: SpellChoice, level: 0 | 1): CompendiumEntry[] {
  if (!CHARGEN_CLASSES_2024[c.cls].spellAbility) return [];
  const given = new Set(givenSpells2024(c));
  return classSpells(RULES, c.cls)
    .filter((key) => !given.has(key))
    .map((key) => srdEntry('s', key, RULES))
    .filter((e): e is CompendiumEntry => e?.level === level);
}

const classSheet = (cls: DndClassKey) => ({
  templateId: 'dnd5e',
  values: { class: `${DND_CLASSES[cls].name[0]} ${CHARGEN_LEVEL}` },
});
export const masteryCount = (cls: DndClassKey): number => masterySlots(RULES, classSheet(cls));
export const masteryOptions = (cls: DndClassKey): WeaponKind[] => masteryChoices(classSheet(cls));

// ---- Prüfung ----

function checkOrigin(c: Chargen2024Choice) {
  const sp = SPECIES_2024[c.species];
  const bg = BACKGROUNDS_2024[c.background];
  need(sp.lineages ? Object.hasOwn(sp.lineages, c.lineage ?? '') : c.lineage === undefined);
  need(Boolean(sp.originFeat) === Boolean(c.speciesFeat));
  need(c.background === 'custom' || !c.backgroundName);
  need(boostValid(c));
  const feats = [c.backgroundFeat, ...(c.speciesFeat ? [c.speciesFeat] : [])];
  need(feats.every((f) => (ORIGIN_FEAT_KEYS as readonly string[]).includes(f.pick)));
  need(!bg.feat || c.backgroundFeat.pick === bg.feat);
  need(!bg.list || c.backgroundFeat.list === bg.list);
  // Eingeweihter der Magie: jedes Mal eine andere Liste.
  need(distinct(feats.flatMap((f) => (f.pick === 'magicInitiate' ? [f.list] : []))));
}

function checkSkills(c: Chargen2024Choice) {
  const sp = SPECIES_2024[c.species];
  const bg = BACKGROUNDS_2024[c.background];
  const { skillCount, expertise = 0 } = CHARGEN_CLASSES[c.cls];
  const free = sp.skill === undefined ? !c.speciesSkill : Boolean(c.speciesSkill);
  const allowed = !sp.skill || (c.speciesSkill && sp.skill.includes(c.speciesSkill));
  const options = classSkills2024(c.cls);
  const all = [...grantedSkills2024(c), ...c.skills];
  const exp = c.expertise ?? [];
  const ok =
    free &&
    Boolean(allowed) &&
    (c.backgroundSkills ?? []).length === bg.freeSkills &&
    c.skills.length === skillCount &&
    c.skills.every((s) => options.includes(s)) &&
    distinct(all) &&
    exp.length === expertise &&
    distinct(exp) &&
    // Expertise auch auf Fertigkeiten aus „Begabt“.
    exp.every((s) => [...all, ...featSkills(c)].includes(s));
  need(ok, 'chargenSkills');
}

/** Fertigkeiten aus „Begabt“; bei anderen Talenten zählt das Feld nicht. */
const featSkills = (c: Chargen2024Choice): SkillKey[] =>
  [c.backgroundFeat, c.speciesFeat].flatMap((f) => (f?.pick === 'skilled' ? (f.skills ?? []) : []));

function checkClass(c: Chargen2024Choice) {
  const cls = CHARGEN_CLASSES_2024[c.cls];
  need(cls.options ? !!c.option && cls.options.keys.includes(c.option) : !c.option);
  need(Boolean(cls.style) === Boolean(c.style));
  need(c.pack < cls.packs.length);
  need(c.languages.length === languageCount(c.cls) && distinct(c.languages));
  const kinds = masteryOptions(c.cls);
  need(c.masteries.length <= masteryCount(c.cls) && distinct(c.masteries));
  need(c.masteries.every((k) => kinds.includes(k)));
}

function checkSpells(c: Chargen2024Choice) {
  const counts = spellCounts2024(c);
  const ok = (picked: readonly string[], level: 0 | 1, n: number) => {
    const options = spellOptions2024(c, level).map(spellKeyOf);
    return picked.length === n && distinct(picked) && picked.every((k) => options.includes(k));
  };
  need(ok(c.cantrips, 0, counts.cantrips) && ok(c.spells, 1, counts.spells), 'chargenSpells');
}

/** Wirft `ChargenError`, wenn die Wahl nicht zu den Regeln passt (Talente prüft der Bau). */
export function validateChoice2024(c: Chargen2024Choice): void {
  need(scoresValid(c.method, c.scores), 'chargenScores');
  checkOrigin(c);
  checkSkills(c);
  checkClass(c);
  checkSpells(c);
}

// ---- Bogen bauen ----

const SPELL_ENTRY = (key: string) => srdEntry('s', key, RULES)!;

const usesOf = (f: ClassFeature, scores: Scores): number | null =>
  f.uses === undefined
    ? null
    : typeof f.uses === 'number'
      ? f.uses
      : Math.max(f.uses.min, abilityModifier(scores[f.uses.ability]) + f.uses.plus);

/** Würfel und Zähler der Klasse. */
function classItems(c: Chargen2024Choice, values: Values, scores: Scores, lang: Lang) {
  const own = (CHARGEN_CLASSES_2024[c.cls].features ?? [])
    .filter((f) => f.roll)
    .map((f): SheetItem => {
      const uses = usesOf(f, scores);
      return { ...countedItem(f.name, 0, lang, f.roll), uses, usesMax: uses };
    });
  const before = { templateId: 'dnd5e', values: { ...values, class: '' } };
  const after = { templateId: 'dnd5e', values };
  return levelCasterItems(levelFeatureItems(own, before, after, lang), before, after, lang);
}

function classSpellItems(c: Chargen2024Choice, lang: Lang): SheetItem[] {
  const always = alwaysPreparedKeys(RULES, c.cls, CHARGEN_LEVEL, false).map((k) => {
    const free = freeCasts(k, CHARGEN_LEVEL);
    const e = SPELL_ENTRY(k);
    return free
      ? freeSpell(e, lang, free)
      : { ...spellItem(e, lang), prepared: true, alwaysPrepared: true };
  });
  return [...always, ...[...c.cantrips, ...c.spells].map((k) => spellItem(SPELL_ENTRY(k), lang))];
}

function baseFeatures(c: Chargen2024Choice, lang: Lang): string {
  const cls = CHARGEN_CLASSES_2024[c.cls];
  const option = c.option ? CLASS_OPTIONS[c.option] : null;
  const chosen = option
    ? `${tr(cls.options!.label, lang)}: ${tr(option.name, lang)} – ${tr(option.text, lang)}`
    : null;
  const names = classFeatures(RULES, c.cls, CHARGEN_LEVEL, lang).filter(
    (f) => !cls.options || f !== tr(cls.options.label, lang),
  );
  return [
    ...SPECIES_2024[c.species].traits.map((t) => tr(t, lang)),
    ...names,
    ...(chosen ? [chosen] : []),
  ].join('\n');
}

function profText(c: Chargen2024Choice, lang: Lang): string {
  const { tool } = BACKGROUNDS_2024[c.background];
  const profs = (c.option && CLASS_OPTIONS[c.option].profs) || CHARGEN_CLASSES_2024[c.cls].profs;
  const exp = c.expertise ?? [];
  const names = [...grantedSkills2024(c), ...c.skills, ...featSkills(c)].map(
    (s) => tr(SKILL_NAMES[s], lang) + (exp.includes(s) ? ' (Expertise)' : ''),
  );
  return [
    tr(profs, lang),
    ...(tool ? [`${lang === 'en' ? 'Background' : 'Hintergrund'}: ${tr(tool, lang)}`] : []),
    `${lang === 'en' ? 'Skills' : 'Fertigkeiten'}: ${names.join(', ')}`,
  ].join('\n');
}

function baseValues(c: Chargen2024Choice, scores: Scores, lang: Lang): Values {
  const sp = SPECIES_2024[c.species];
  const bg = BACKGROUNDS_2024[c.background];
  const cls = CHARGEN_CLASSES_2024[c.cls];
  const lineage = c.lineage ? sp.lineages?.[c.lineage] : undefined;
  const mod = (k: AsiAbility) => abilityModifier(scores[k]);
  const { die, name } = DND_CLASSES[c.cls];
  const classText = `${tr(name, lang)} ${CHARGEN_LEVEL}`;
  const hp = Math.max(1, die + mod('con')) + (sp.hpPerLevel ?? 0) * CHARGEN_LEVEL;
  const darkvision = lineage?.darkvision ?? sp.darkvision;
  const resist = resistText(lineage?.resist ?? sp.resist, lang);
  const languages = [
    COMMON,
    ...c.languages.map((k) => LANGUAGES_2024[k]),
    ...(cls.language ? [cls.language] : []),
  ];
  return {
    [SHEET_EDITION_KEY]: RULES,
    class: classText,
    species: speciesLabel2024(c.species, c.lineage, lang),
    background: c.backgroundName || tr(bg.name, lang),
    ...(c.alignment ? { alignment: c.alignment } : {}),
    xp: 0,
    ...scores,
    ...Object.fromEntries(CHARGEN_CLASSES[c.cls].saves.map((k) => [SAVE_FIELD[k], mod(k) + PROF])),
    ...Object.fromEntries(
      [...grantedSkills2024(c), ...c.skills].map((s) => [s, mod(SKILL_ABILITY[s]) + PROF]),
    ),
    speed: lineage?.speed ?? sp.speed,
    ...(darkvision ? { darkvision } : {}),
    hpMax: hp,
    hp,
    hitDice: `${CHARGEN_LEVEL}${lang === 'en' ? 'd' : 'W'}${die}`,
    prof: PROF,
    ...(resist ? { dmgResist: resist } : {}),
    skills: profText(c, lang),
    languages: languages.map((l) => tr(l, lang)).join(', '),
    features: baseFeatures(c, lang),
    gold: cls.packs[c.pack]!.gold + (c.backgroundPack === 1 ? BACKGROUND_GOLD : bg.gold),
    ...firstSlots(RULES, classText),
    ...(c.style ? { [STYLE_KEYS[0]]: c.style } : {}),
    ...Object.fromEntries(c.masteries.map((k, i) => [MASTERY_KEYS[i]!, k])),
    acAuto: true,
  };
}

const FEAT_ERRORS: Partial<Record<FeatPick['pick'], ChargenError['code']>> = {
  skilled: 'chargenSkills',
  magicInitiate: 'chargenSpells',
};

/** Herkunftstalent einrechnen; der Regeltext kommt mit in die Merkmale. */
function withFeat(b: BuiltCharacter, pick: FeatPick, caster: boolean, lang: Lang): BuiltCharacter {
  try {
    const at = { oldLevel: 0, prof: PROF, epic: false, caster };
    const r = applyFeat(RULES, b, pick, at, lang);
    const line = `${r.text}: ${tr(FEATS[pick.pick].text, lang)}`;
    return {
      values: { ...b.values, ...r.values, features: `${String(b.values['features'])}\n${line}` },
      items: [...b.items, ...r.items],
    };
  } catch (err) {
    if (err instanceof FeatError) throw new ChargenError(FEAT_ERRORS[pick.pick] ?? 'chargenChoice');
    throw err;
  }
}

/** Expertise der Klasse: Übungsbonus zählt doppelt. */
const withExpertise = (values: Values, skills: readonly SkillKey[]): Values => ({
  ...values,
  ...Object.fromEntries(skills.map((s) => [s, Number(values[s]) + PROF])),
});

/** Gleichnamige Zauber nur einmal; der erste (mit freien Einsätzen) bleibt. */
const uniqueSpells = (items: readonly SheetItem[]): SheetItem[] =>
  items.filter(
    (it, i) => it.level === undefined || items.findIndex((x) => x.name === it.name) === i,
  );

/** Fertiger Bogen Stufe 1 aus der Wahl; prüft vorher (`ChargenError`). */
export function buildCharacter2024(c: Chargen2024Choice, lang: Lang = 'de'): BuiltCharacter {
  validateChoice2024(c);
  const bg = BACKGROUNDS_2024[c.background];
  const cls = CHARGEN_CLASSES_2024[c.cls];
  const scores = finalScores2024(c);
  const values = baseValues(c, scores, lang);
  const gear = [...cls.packs[c.pack]!.items, ...(c.backgroundPack === 0 ? bg.items : [])];
  const items = [
    ...equipFirst(gearItems(gear, lang, RULES)),
    ...classItems(c, values, scores, lang),
    ...uniqueSpells([
      ...speciesItems(values, 0, CHARGEN_LEVEL, PROF, lang),
      ...classSpellItems(c, lang),
    ]),
  ];
  const feats = [c.backgroundFeat, ...(c.speciesFeat ? [c.speciesFeat] : [])];
  const built = feats.reduce<BuiltCharacter>(
    (b, pick) => withFeat(b, pick, Boolean(cls.spellAbility), lang),
    { values, items },
  );
  const done = withExpertise(built.values, c.expertise ?? []);
  return {
    values: { ...done, ac: computeAc({ values: done, items: built.items }).ac },
    items: built.items,
  };
}
