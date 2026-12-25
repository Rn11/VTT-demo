import { z } from 'zod';
import { handShape } from './hand-schema';
import { startLevelShape } from './start-level-schema';
import { computeAc } from './armor';
import { levelCasterItems } from './caster-features';
import {
  ABILITY_METHODS,
  CHARGEN_LEVEL,
  ChargenError,
  SCORE_CAP,
  backgroundTraits,
  classSkillCount,
  equipFirst,
  firstSlots,
  fromBook,
  unique,
  gearItems,
  oneLine,
  scoresSchema,
  scoresValid,
  type BuiltCharacter,
  type Scores,
} from './chargen';
import {
  BACKGROUND_GOLD,
  CLASS_OPTIONS,
  CLASS_OPTION_KEYS,
  COMMON,
  LANGUAGES_2024,
  LANGUAGE_2024_KEYS,
} from './chargen-2024-data';
import {
  SAVE_FIELD,
  SKILL_ABILITY,
  SKILL_KEYS,
  SKILL_NAMES,
  type ClassFeature,
  type SkillKey,
} from './chargen-data';
import { countedItem, levelFeatureItems } from './class-features';
import type { CompendiumEntry } from './compendium';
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
import { FIGHTING_STYLES, STYLE_KEYS } from './fighting-style-keys';
import { isOrder, orderValues } from './order-bonus';
import {
  REF_MAX,
  WIZARD_FIRST,
  cantripCount,
  classFeatures,
  spellItem,
  spellKeyOf,
  type Name,
} from './levelup';
import { PREPARED_2024 } from './levelup-spells';
import { alwaysPreparedKeys, freeCasts } from './domain-spells';
import { gainFeatures } from './build-gain';
import { ownSpeciesOf, srdBook, type Rulebook } from './rulebook';
import { abilityModifier } from './sheets';
import { resistText, speciesItems } from './species-2024';
import { listedSpells, spellByKey, spellLists, withNamesakes } from './class-spells';
import { applyOwnRules, withOwnRules } from './own-rules-of';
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

const bookRef = z.string().min(1).max(REF_MAX);
const spellList = (max: number) => z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(max);
const weaponKinds = Object.keys(WEAPON_KINDS) as [WeaponKind, ...WeaponKind[]];

export const chargen2024Schema = z.object({
  /** SRD-Schlüssel oder eigener Eintrag (`own:<Kennung>`), ebenso Klasse und Hintergrund. */
  species: bookRef,
  /** Abstammung (Drachenblütiger, Elf, Gnom, Goliath, Tiefling). */
  lineage: z.string().min(1).max(LINEAGE_MAX).optional(),
  speciesSkill: z.enum(SKILL_KEYS).optional(),
  /** Mensch: Herkunftstalent. */
  speciesFeat: featPickSchema.optional(),
  cls: bookRef,
  background: bookRef,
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
  /** Fertigen Bogen nach 2024 anlegen, auf Wunsch gleich höher als Stufe 1; nur in Abenteuern mit diesem Regelstand. */
  z.object({
    type: z.literal('character.build2024'),
    ...handShape,
    ...startLevelShape,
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
  book: Rulebook = srdBook(),
): boolean =>
  c.boost.length === BOOST_POINTS &&
  c.boost.every((k) => fromBook(book.backgrounds2024, c.background).abilities.includes(k)) &&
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

export const classSkills2024 = (cls: string, book: Rulebook = srdBook()): readonly SkillKey[] =>
  fromBook(book.classes, cls).create2024.skills ?? SKILL_KEYS;

/** Fertigkeiten aus Hintergrund und Spezies (ohne Talente). */
export const grantedSkills2024 = (
  c: Pick<Chargen2024Choice, 'species' | 'background' | 'backgroundSkills' | 'speciesSkill'>,
  book: Rulebook = srdBook(),
): SkillKey[] => [
  ...unique([
    ...(fromBook(book.species2024, c.species).skills ?? []),
    ...fromBook(book.backgrounds2024, c.background).skills,
  ]),
  ...(c.backgroundSkills ?? []),
  ...(c.speciesSkill ? [c.speciesSkill] : []),
];

export const languageCount = (cls: string, book: Rulebook = srdBook()): number =>
  LANGUAGE_COUNT + (fromBook(book.classes, cls).create2024.moreLanguages ?? 0);

type SpellChoice = Pick<Chargen2024Choice, 'species' | 'lineage' | 'cls' | 'option'>;

/** Zaubertricks und Zauber, die auf Stufe 1 zu wählen sind (Magier: ins Zauberbuch). */
export function spellCounts2024(
  c: Pick<Chargen2024Choice, 'cls' | 'option'>,
  book: Rulebook = srdBook(),
): {
  cantrips: number;
  spells: number;
} {
  const like = fromBook(book.classes, c.cls).cast?.like;
  if (!like) return { cantrips: 0, spells: 0 };
  const extra = c.option ? (CLASS_OPTIONS[c.option].cantrips ?? 0) : 0;
  return {
    cantrips: cantripCount(like, CHARGEN_LEVEL) + extra,
    spells: like === 'wizard' ? WIZARD_FIRST : (PREPARED_2024[like]?.[0] ?? 0),
  };
}

/** Zauber, die Spezies und Klasse ohnehin mitbringen. */
export function givenSpells2024(c: SpellChoice, book: Rulebook = srdBook()): string[] {
  const { lineages } = fromBook(book.species2024, c.species);
  const lineage = c.lineage ? lineages?.[c.lineage] : undefined;
  const { srd } = fromBook(book.classes, c.cls);
  const keys = [
    ...(lineage?.cantrips ?? []),
    ...(lineage?.spells ?? []).filter(([l]) => l <= CHARGEN_LEVEL).map(([, k]) => k),
    ...(srd ? alwaysPreparedKeys(RULES, srd, CHARGEN_LEVEL, false) : []),
  ];
  return withNamesakes(RULES, keys, book.custom);
}

/** Zauber der Klassenliste (Grad 0 oder 1) ohne die geschenkten. */
export function spellOptions2024(
  c: SpellChoice,
  level: 0 | 1,
  book: Rulebook = srdBook(),
): CompendiumEntry[] {
  const cls = fromBook(book.classes, c.cls);
  const given = new Set(givenSpells2024(c, book));
  return listedSpells(RULES, spellLists(cls), book.custom).filter(
    (e) => e.level === level && !given.has(spellKeyOf(e)),
  );
}

const classSheet = (cls: string, book: Rulebook) => ({
  templateId: 'dnd5e',
  values: withOwnRules({ class: `${fromBook(book.classes, cls).name[0]} ${CHARGEN_LEVEL}` }, book),
});
export const masteryCount = (cls: string, book: Rulebook = srdBook()): number =>
  masterySlots(RULES, classSheet(cls, book));
export const masteryOptions = (cls: string, book: Rulebook = srdBook()): WeaponKind[] =>
  masteryCount(cls, book) ? masteryChoices(classSheet(cls, book)) : [];

// ---- Prüfung ----

function checkOrigin(c: Chargen2024Choice, book: Rulebook) {
  const sp = fromBook(book.species2024, c.species);
  const bg = fromBook(book.backgrounds2024, c.background);
  need(sp.lineages ? Object.hasOwn(sp.lineages, c.lineage ?? '') : c.lineage === undefined);
  need(Boolean(sp.originFeat) === Boolean(c.speciesFeat));
  need(c.background === 'custom' || !c.backgroundName);
  need(boostValid(c, book));
  const feats = [c.backgroundFeat, ...(c.speciesFeat ? [c.speciesFeat] : [])];
  need(feats.every((f) => (ORIGIN_FEAT_KEYS as readonly string[]).includes(f.pick)));
  need(!bg.feat || c.backgroundFeat.pick === bg.feat);
  need(!bg.list || c.backgroundFeat.list === bg.list);
  // Eingeweihter der Magie: jedes Mal eine andere Liste.
  need(distinct(feats.flatMap((f) => (f.pick === 'magicInitiate' ? [f.list] : []))));
}

function checkSkills(c: Chargen2024Choice, book: Rulebook) {
  const sp = fromBook(book.species2024, c.species);
  const bg = fromBook(book.backgrounds2024, c.background);
  const { expertise = 0 } = fromBook(book.classes, c.cls).create;
  const free = sp.skill === undefined ? !c.speciesSkill : Boolean(c.speciesSkill);
  const allowed = !sp.skill || (c.speciesSkill && sp.skill.includes(c.speciesSkill));
  const options = classSkills2024(c.cls, book);
  const granted = grantedSkills2024(c, book);
  const all = [...granted, ...c.skills];
  const exp = c.expertise ?? [];
  const ok =
    free &&
    Boolean(allowed) &&
    (c.backgroundSkills ?? []).length === bg.freeSkills &&
    c.skills.length === classSkillCount(c.cls, granted, book) &&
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

function checkClass(c: Chargen2024Choice, book: Rulebook) {
  const cls = fromBook(book.classes, c.cls).create2024;
  need(cls.options ? !!c.option && cls.options.keys.includes(c.option) : !c.option);
  need(Boolean(cls.style) === Boolean(c.style));
  need(c.pack < cls.packs.length);
  need(c.languages.length === languageCount(c.cls, book) && distinct(c.languages));
  const kinds = masteryOptions(c.cls, book);
  need(c.masteries.length <= masteryCount(c.cls, book) && distinct(c.masteries));
  need(c.masteries.every((k) => kinds.includes(k)));
}

function checkSpells(c: Chargen2024Choice, book: Rulebook) {
  const counts = spellCounts2024(c, book);
  const ok = (picked: readonly string[], level: 0 | 1, n: number) => {
    const options = spellOptions2024(c, level, book).map(spellKeyOf);
    return picked.length === n && distinct(picked) && picked.every((k) => options.includes(k));
  };
  need(ok(c.cantrips, 0, counts.cantrips) && ok(c.spells, 1, counts.spells), 'chargenSpells');
}

/** Wirft `ChargenError`, wenn die Wahl nicht zu den Regeln passt (Talente prüft der Bau). */
export function validateChoice2024(c: Chargen2024Choice, book: Rulebook = srdBook()): void {
  need(scoresValid(c.method, c.scores), 'chargenScores');
  checkOrigin(c, book);
  checkSkills(c, book);
  checkClass(c, book);
  checkSpells(c, book);
}

// ---- Bogen bauen ----

const spellEntry = (key: string, book: Rulebook) => spellByKey(RULES, key, book.custom)!;

const usesOf = (f: ClassFeature, scores: Scores): number | null =>
  f.uses === undefined
    ? null
    : typeof f.uses === 'number'
      ? f.uses
      : Math.max(f.uses.min, abilityModifier(scores[f.uses.ability]) + f.uses.plus);

/** Würfel und Zähler der Klasse. */
function classItems(
  c: Chargen2024Choice,
  values: Values,
  scores: Scores,
  lang: Lang,
  book: Rulebook,
) {
  const own = (fromBook(book.classes, c.cls).create2024.features ?? [])
    .filter((f) => f.roll)
    .map((f): SheetItem => {
      const uses = usesOf(f, scores);
      return { ...countedItem(f.name, 0, lang, f.roll), uses, usesMax: uses };
    });
  const before = { templateId: 'dnd5e', values: { ...values, class: '' } };
  const after = { templateId: 'dnd5e', values };
  return levelCasterItems(levelFeatureItems(own, before, after, lang), before, after, lang);
}

function classSpellItems(c: Chargen2024Choice, lang: Lang, book: Rulebook): SheetItem[] {
  const { srd } = fromBook(book.classes, c.cls);
  const keys = srd ? alwaysPreparedKeys(RULES, srd, CHARGEN_LEVEL, false) : [];
  const always = keys.map((k) => {
    const free = freeCasts(k, CHARGEN_LEVEL);
    const e = spellEntry(k, book);
    return free
      ? freeSpell(e, lang, free)
      : { ...spellItem(e, lang), prepared: true, alwaysPrepared: true };
  });
  return [
    ...always,
    ...[...c.cantrips, ...c.spells].map((k) => spellItem(spellEntry(k, book), lang)),
  ];
}

function baseFeatures(c: Chargen2024Choice, lang: Lang, book: Rulebook): string {
  const cls = fromBook(book.classes, c.cls).create2024;
  const option = c.option ? CLASS_OPTIONS[c.option] : null;
  const chosen = option
    ? `${tr(cls.options!.label, lang)}: ${tr(option.name, lang)} – ${tr(option.text, lang)}`
    : null;
  const { srd, create } = fromBook(book.classes, c.cls);
  const names = (
    srd
      ? classFeatures(RULES, srd, CHARGEN_LEVEL, lang)
      : create.features.map((f) => tr(f.name, lang))
  ).filter((f) => !cls.options || f !== tr(cls.options.label, lang));
  return [
    ...fromBook(book.species2024, c.species).traits.map((t) => tr(t, lang)),
    ...names,
    ...(chosen ? [chosen] : []),
    ...backgroundTraits(book, c.background),
  ].join('\n');
}

function profText(c: Chargen2024Choice, lang: Lang, book: Rulebook): string {
  const { tool } = fromBook(book.backgrounds2024, c.background);
  const profs =
    (c.option && CLASS_OPTIONS[c.option].profs) || fromBook(book.classes, c.cls).create2024.profs;
  const exp = c.expertise ?? [];
  const names = [...grantedSkills2024(c, book), ...c.skills, ...featSkills(c)].map(
    (s) => tr(SKILL_NAMES[s], lang) + (exp.includes(s) ? ' (Expertise)' : ''),
  );
  return [
    tr(profs, lang),
    ...(tool ? [`${lang === 'en' ? 'Background' : 'Hintergrund'}: ${tr(tool, lang)}`] : []),
    `${lang === 'en' ? 'Skills' : 'Fertigkeiten'}: ${names.join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function baseValues(c: Chargen2024Choice, scores: Scores, lang: Lang, book: Rulebook): Values {
  const sp = fromBook(book.species2024, c.species);
  const bg = fromBook(book.backgrounds2024, c.background);
  const cls = fromBook(book.classes, c.cls).create2024;
  const lineage = c.lineage ? sp.lineages?.[c.lineage] : undefined;
  const mod = (k: AsiAbility) => abilityModifier(scores[k]);
  const { die, name } = fromBook(book.classes, c.cls);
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
    species: lineage ? `${tr(sp.name, lang)} (${tr(lineage.name, lang)})` : tr(sp.name, lang),
    background: c.backgroundName || tr(bg.name, lang),
    ...(c.alignment ? { alignment: c.alignment } : {}),
    xp: 0,
    ...scores,
    ...Object.fromEntries(
      fromBook(book.classes, c.cls).create.saves.map((k) => [SAVE_FIELD[k], mod(k) + PROF]),
    ),
    ...Object.fromEntries(
      [...grantedSkills2024(c, book), ...c.skills].map((s) => [s, mod(SKILL_ABILITY[s]) + PROF]),
    ),
    speed: lineage?.speed ?? sp.speed,
    ...(darkvision ? { darkvision } : {}),
    hpMax: hp,
    hp,
    hitDice: `${CHARGEN_LEVEL}${lang === 'en' ? 'd' : 'W'}${die}`,
    prof: PROF,
    ...(resist ? { dmgResist: resist } : {}),
    skills: profText(c, lang, book),
    languages: languages.map((l) => tr(l, lang)).join(', '),
    features: baseFeatures(c, lang, book),
    gold: cls.packs[c.pack]!.gold + (c.backgroundPack === 1 ? BACKGROUND_GOLD : bg.gold),
    ...firstSlots(RULES, classText, book),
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
function withFeat(
  b: BuiltCharacter,
  pick: FeatPick,
  caster: boolean,
  lang: Lang,
  book: Rulebook,
): BuiltCharacter {
  try {
    const at = { oldLevel: 0, prof: PROF, epic: false, caster, custom: book.custom };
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
export function buildCharacter2024(
  c: Chargen2024Choice,
  lang: Lang = 'de',
  book: Rulebook = srdBook(),
): BuiltCharacter {
  validateChoice2024(c, book);
  const bg = fromBook(book.backgrounds2024, c.background);
  const cls = fromBook(book.classes, c.cls).create2024;
  const scores = finalScores2024(c);
  const values = baseValues(c, scores, lang, book);
  const gear = [...cls.packs[c.pack]!.items, ...(c.backgroundPack === 0 ? bg.items : [])];
  const items = [
    ...equipFirst(gearItems(gear, lang, RULES, book.custom)),
    ...classItems(c, values, scores, lang, book),
    ...uniqueSpells([
      ...(ownSpeciesOf(book, values['species'])
        ? []
        : speciesItems(values, 0, CHARGEN_LEVEL, PROF, lang)),
      ...classSpellItems(c, lang, book),
    ]),
  ];
  const feats = [c.backgroundFeat, ...(c.speciesFeat ? [c.speciesFeat] : [])];
  const built = feats.reduce<BuiltCharacter>(
    (b, pick) => withFeat(b, pick, Boolean(cls.spellAbility), lang, book),
    { values, items },
  );
  const trained = withExpertise(built.values, c.expertise ?? []);
  const done = isOrder(c.option) ? { ...trained, ...orderValues(trained, [c.option]) } : trained;
  const all = gainFeatures(built.items, book, RULES, null, done, lang);
  const sheet = applyOwnRules({ values: done, items: all }, book);
  return { values: { ...sheet.values, ac: computeAc(sheet).ac }, items: sheet.items };
}
