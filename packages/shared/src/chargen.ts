import { z } from 'zod';
import { handShape } from './hand-schema';
import { startLevelShape } from './start-level-schema';
import type { Character, SheetItem } from './types';
import { abilityModifier } from './sheets';
import { DAMAGE_TYPE_NAMES } from './damage';
import { srdKeyOf } from './compendium-edition';
import { DEFAULT_EDITION, type Edition } from './edition';
import { srdEntry } from './compendium-i18n';
import { listedSpells, spellByKey, spellLists } from './class-spells';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { localizeEntry } from './compendium-i18n';
import type { Name } from './levelup-data';
import { REF_MAX, expectedSlots, parseClasses } from './levelup';
import { gainFeatures } from './build-gain';
import { applyOwnRules } from './own-rules-of';
import { findEntryByName } from './catalog';
import { NAMED_GEAR, srdBook, type Rulebook } from './rulebook';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';
import { armorOf, computeAc } from './armor';
import { slotKey, slotMaxKey } from './uses';
import {
  ANCESTRIES,
  ANCESTRY_KEYS,
  GEAR,
  SAVE_FIELD,
  SKILL_ABILITY,
  SKILL_KEYS,
  SKILL_NAMES,
  type ChargenClass,
  type ClassFeature,
  type GearRow,
  type SkillKey,
} from './chargen-data';

export * from './chargen-data';

/**
 * Geführte Charaktererstellung D&D 5e (Stufe 1): prüft die Wahl und baut daraus einen fertigen
 * Bogen (Werte + Inventar). Der Server ruft `buildCharacter` auf, der Client nutzt dieselben
 * Funktionen für Vorschau und Zähler.
 */

type Lang = 'de' | 'en';
type Values = Character['values'];
export type Scores = Record<AsiAbility, number>;

export const STANDARD_ARRAY: readonly number[] = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;
/** Kosten je Wert 8–15. */
const POINT_COST: Readonly<Record<number, number>> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};
export const ROLL_MIN = 3;
export const ROLL_MAX = 18;
export const SCORE_CAP = 20;
export const CHARGEN_LEVEL = 1;
const PROF = 2;
export const ABILITY_METHODS = ['standard', 'pointBuy', 'roll'] as const;
export type AbilityMethod = (typeof ABILITY_METHODS)[number];
const SPELL_NAME_MAX = 40;
const bookRef = z.string().min(1).max(REF_MAX);
const LABEL_MAX = 40;
export const oneLine = z
  .string()
  .trim()
  .max(LABEL_MAX)
  .regex(/^[^\n\r]*$/);

const score = z.number().int().min(ROLL_MIN).max(ROLL_MAX);
export const scoresSchema = z.object({
  str: score,
  dex: score,
  con: score,
  int: score,
  wis: score,
  cha: score,
});
const skillList = (max: number) => z.array(z.enum(SKILL_KEYS)).max(max);
const spellList = (max: number) => z.array(z.string().min(1).max(SPELL_NAME_MAX)).max(max);

export const chargenChoiceSchema = z.object({
  /** SRD-Schlüssel oder eigener Eintrag (`own:<Kennung>`), ebenso Klasse und Hintergrund. */
  species: bookRef,
  ancestry: z.enum(ANCESTRY_KEYS).optional(),
  /** Halbelf: zwei Attribute mit +1. */
  speciesBonus: z.array(z.enum(ASI_ABILITIES)).max(3).optional(),
  speciesSkills: skillList(2).optional(),
  /** Hochelf: Zaubertrick aus der Magierliste. */
  speciesCantrip: z.string().min(1).max(SPELL_NAME_MAX).optional(),
  cls: bookRef,
  background: bookRef,
  backgroundName: oneLine.optional(),
  backgroundSkills: skillList(2).optional(),
  alignment: oneLine.optional(),
  method: z.enum(ABILITY_METHODS),
  /** Grundwerte vor Volksboni. */
  scores: scoresSchema,
  skills: skillList(4),
  expertise: skillList(2).optional(),
  pack: z.union([z.literal(0), z.literal(1)]),
  cantrips: spellList(4),
  spells: spellList(6),
});
export type ChargenChoice = z.infer<typeof chargenChoiceSchema>;

export const chargenMessages = [
  /** Fertigen Bogen (D&D 5e) anlegen, auf Wunsch gleich höher als Stufe 1; Spieler nur für sich selbst. */
  z.object({
    type: z.literal('character.build'),
    ...handShape,
    ...startLevelShape,
    name: z.string().trim().min(1).max(120),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: chargenChoiceSchema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export type ChargenErrorCode =
  'buildGone' | 'chargenScores' | 'chargenChoice' | 'chargenSkills' | 'chargenSpells';

export class ChargenError extends Error {
  constructor(public readonly code: ChargenErrorCode) {
    super(code);
  }
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];

/** Eintrag des Regelbuchs; eigenes Material kann inzwischen gelöscht sein. */
export function fromBook<T>(table: Readonly<Record<string, T>>, ref: string): T {
  const found = Object.hasOwn(table, ref) ? table[ref] : undefined;
  if (found === undefined) throw new ChargenError('buildGone');
  return found;
}
const distinct = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;
/** Dieselbe Fertigkeit aus Volk und Hintergrund zählt einmal. */
export const unique = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

// ---------------------------------------------------------------------------------------------
// Attribute

export const pointBuyCost = (s: number): number => POINT_COST[s] ?? Infinity;

/** Verbrauchte Punkte beim Kaufen (Infinity bei Werten außerhalb 8–15). */
export function pointBuySpent(scores: Scores): number {
  return ASI_ABILITIES.reduce((sum, k) => sum + pointBuyCost(scores[k]), 0);
}

export function scoresValid(method: AbilityMethod, scores: Scores): boolean {
  const list = ASI_ABILITIES.map((k) => scores[k]);
  if (method === 'standard')
    return [...list].sort((a, b) => b - a).join() === STANDARD_ARRAY.join();
  if (method === 'pointBuy') return pointBuySpent(scores) <= POINT_BUY_BUDGET;
  return list.every((s) => Number.isInteger(s) && s >= ROLL_MIN && s <= ROLL_MAX);
}

/** Werte nach Volksboni (höchstens 20). */
export function finalScores(
  c: Pick<ChargenChoice, 'species' | 'speciesBonus' | 'scores'>,
  book: Rulebook = srdBook(),
): Scores {
  const sp = fromBook(book.species, c.species);
  const free = sp.freeBonus ? (c.speciesBonus ?? []) : [];
  const out = { ...c.scores };
  for (const k of ASI_ABILITIES) {
    const plus = (sp.bonus[k] ?? 0) + (free.includes(k) ? 1 : 0);
    out[k] = Math.min(SCORE_CAP, out[k] + plus);
  }
  return out;
}

/** Vorschlag: Werte absteigend auf die wichtigsten Attribute der Klasse verteilen. */
export function suggestScores(
  cls: string,
  values: readonly number[],
  book: Rulebook = srdBook(),
): Scores {
  const { primary } = fromBook(book.classes, cls).create;
  const order = [...primary, ...ASI_ABILITIES.filter((k) => !primary.includes(k))];
  const sorted = [...values].sort((a, b) => b - a);
  const out = {} as Scores;
  order.forEach((k, i) => (out[k] = sorted[i] ?? POINT_BUY_MIN));
  return out;
}

/** Sechs Werte aus einem Wurf mit ABILITY_ROLL_EXPRESSION (je Gruppe die behaltenen Würfel). */
export function scoresFromRoll(roll: {
  terms: readonly { type: string; rolls?: readonly { value: number; kept: boolean }[] }[];
}): number[] {
  return roll.terms
    .filter((t) => t.type === 'dice' && t.rolls)
    .map((t) => t.rolls!.filter((r) => r.kept).reduce((s, r) => s + r.value, 0));
}

// ---------------------------------------------------------------------------------------------
// Fertigkeiten und Zauber

/** Fertigkeiten, die Volk und Hintergrund fest bzw. frei gewählt mitbringen. */
export function grantedSkills(
  c: Pick<ChargenChoice, 'species' | 'speciesSkills' | 'background' | 'backgroundSkills'>,
  book: Rulebook = srdBook(),
): SkillKey[] {
  const sp = fromBook(book.species, c.species);
  const bg = fromBook(book.backgrounds, c.background);
  return [
    ...unique([...(sp.skills ?? []), ...bg.skills]),
    ...(sp.freeSkills ? (c.speciesSkills ?? []) : []),
    ...(bg.freeSkills ? (c.backgroundSkills ?? []) : []),
  ];
}

/** Fertigkeiten, die die Klasse wählen lässt: höchstens so viele, wie noch offen sind. */
export function classSkillCount(
  cls: string,
  granted: readonly SkillKey[],
  book: Rulebook = srdBook(),
): number {
  const open = classSkillOptions(cls, book).filter((s) => !granted.includes(s));
  return Math.min(fromBook(book.classes, cls).create.skillCount, open.length);
}

export const classSkillOptions = (cls: string, book: Rulebook = srdBook()): readonly SkillKey[] =>
  fromBook(book.classes, cls).create.skills ?? SKILL_KEYS;

/** Zauber der Klassenliste mit Grad (0 = Zaubertricks, 1 = Grad 1). */
export function classSpellOptions(
  edition: Edition,
  cls: string,
  level: 0 | 1,
  book: Rulebook = srdBook(),
): CompendiumEntry[] {
  const own = fromBook(book.classes, cls);
  if (!own.create.spells) return [];
  return listedSpells(edition, spellLists(own), book.custom).filter((e) => e.level === level);
}

/** Zaubertricks für den Hochelfen (Magierliste). */
export const elfCantripOptions = (
  edition: Edition,
  book: Rulebook = srdBook(),
): CompendiumEntry[] => classSpellOptions(edition, 'wizard', 0, book);

const keyOf = (e: CompendiumEntry) => srdKeyOf(e.id);

/** Wie viele Zaubertricks/Zauber die Klasse auf Stufe 1 wählt (begrenzt auf die Auswahl). */
export function spellCounts(
  edition: Edition,
  cls: string,
  scores: Scores,
  book: Rulebook = srdBook(),
): { cantrips: number; spells: number } {
  const sp = fromBook(book.classes, cls).create.spells;
  if (!sp) return { cantrips: 0, spells: 0 };
  const n =
    sp.prep === 'prepared' ? Math.max(1, abilityModifier(scores[sp.ability]) + 1) : sp.spells;
  return {
    cantrips: Math.min(sp.cantrips, classSpellOptions(edition, cls, 0, book).length),
    spells: Math.min(n, classSpellOptions(edition, cls, 1, book).length),
  };
}

// ---------------------------------------------------------------------------------------------
// Prüfung

function checkSpecies(c: ChargenChoice, edition: Edition, book: Rulebook) {
  const sp = fromBook(book.species, c.species);
  if (Boolean(sp.ancestry) !== Boolean(c.ancestry)) throw new ChargenError('chargenChoice');
  const bonus = c.speciesBonus ?? [];
  if (sp.freeBonus) {
    if (bonus.length !== sp.freeBonus || !distinct(bonus)) throw new ChargenError('chargenChoice');
    if (bonus.some((k) => (sp.bonus[k] ?? 0) > 0)) throw new ChargenError('chargenChoice');
  } else if (bonus.length) throw new ChargenError('chargenChoice');
  const elf = elfCantripOptions(edition, book).map(keyOf);
  if (sp.wizardCantrip ? !elf.includes(c.speciesCantrip ?? '') : c.speciesCantrip)
    throw new ChargenError('chargenChoice');
}

function checkSkills(c: ChargenChoice, book: Rulebook) {
  const sp = fromBook(book.species, c.species);
  const bg = fromBook(book.backgrounds, c.background);
  const cls = fromBook(book.classes, c.cls).create;
  if ((c.speciesSkills ?? []).length !== (sp.freeSkills ?? 0))
    throw new ChargenError('chargenSkills');
  if ((c.backgroundSkills ?? []).length !== bg.freeSkills) throw new ChargenError('chargenSkills');
  const granted = grantedSkills(c, book);
  const options = classSkillOptions(c.cls, book);
  const count = classSkillCount(c.cls, granted, book);
  if (c.skills.length !== count || !c.skills.every((s) => options.includes(s)))
    throw new ChargenError('chargenSkills');
  const all = [...granted, ...c.skills];
  if (!distinct(all)) throw new ChargenError('chargenSkills');
  const exp = c.expertise ?? [];
  if (exp.length !== (cls.expertise ?? 0) || !distinct(exp) || !exp.every((s) => all.includes(s)))
    throw new ChargenError('chargenSkills');
}

function checkSpells(c: ChargenChoice, scores: Scores, edition: Edition, book: Rulebook) {
  const counts = spellCounts(edition, c.cls, scores, book);
  const ok = (picked: readonly string[], level: 0 | 1, n: number) => {
    const options = classSpellOptions(edition, c.cls, level, book).map(keyOf);
    return picked.length === n && distinct(picked) && picked.every((k) => options.includes(k));
  };
  // Hochelf-Zaubertrick zählt nicht doppelt.
  const twice = c.speciesCantrip !== undefined && c.cantrips.includes(c.speciesCantrip);
  if (twice || !ok(c.cantrips, 0, counts.cantrips) || !ok(c.spells, 1, counts.spells))
    throw new ChargenError('chargenSpells');
}

/** Wirft ChargenError, wenn die Wahl nicht zu den Regeln passt. */
export function validateChoice(
  c: ChargenChoice,
  edition: Edition = DEFAULT_EDITION,
  book: Rulebook = srdBook(),
): void {
  if (!scoresValid(c.method, c.scores)) throw new ChargenError('chargenScores');
  if (c.background !== 'custom' && c.backgroundName) throw new ChargenError('chargenChoice');
  checkSpecies(c, edition, book);
  checkSkills(c, book);
  checkSpells(c, finalScores(c, book), edition, book);
}

// ---------------------------------------------------------------------------------------------
// Bogen bauen

function entryItem(e: CompendiumEntry, qty: number, lang: Lang): SheetItem {
  const local = localizeEntry(e, lang);
  const it = entryToSheetItem({ ...local, name: lang === 'en' ? e.nameEn || e.name : e.name });
  return { ...it, qty };
}

const plainItem = (name: string, qty: number): SheetItem => ({
  ...{ kind: 'item', name, qty, note: '', roll: '', uses: null, usesMax: null },
});

function gearItem(
  [key, qty]: GearRow,
  lang: Lang,
  edition: Edition,
  custom: readonly CompendiumEntry[],
): SheetItem | null {
  if (key.startsWith(NAMED_GEAR)) {
    const own = key.slice(NAMED_GEAR.length);
    const known = findEntryByName('item', own, { custom, edition });
    return known ? entryItem(known, qty, lang) : plainItem(own, qty);
  }
  const entry = srdEntry('i', key, edition);
  if (entry) return entryItem(entry, qty, lang);
  const name = GEAR[key];
  if (!name) return null;
  return plainItem(tr(name, lang), qty);
}

/** Ausrüstungszeilen als Inventar (Kompendium-Einträge mit Werten, sonst einfache Gegenstände). */
export function gearItems(
  rows: readonly GearRow[],
  lang: Lang,
  edition: Edition = DEFAULT_EDITION,
  custom: readonly CompendiumEntry[] = [],
): SheetItem[] {
  return rows
    .map((row) => gearItem(row, lang, edition, custom))
    .filter((it): it is SheetItem => it !== null);
}

/** Erste Rüstung und erster Schild werden angelegt. */
export function equipFirst(items: readonly SheetItem[]): SheetItem[] {
  let body = false;
  let shield = false;
  return items.map((it) => {
    const s = armorOf(it);
    if (!s) return it;
    const isShield = s.category === 'shield';
    if (isShield ? shield : body) return it;
    if (isShield) shield = true;
    else body = true;
    return { ...it, equipped: true };
  });
}

function usesOf(f: ClassFeature, scores: Scores): number | null {
  if (f.uses === undefined) return null;
  if (typeof f.uses === 'number') return f.uses;
  return Math.max(f.uses.min, abilityModifier(scores[f.uses.ability]) + f.uses.plus);
}

function featureItems(cls: ChargenClass, scores: Scores, lang: Lang): SheetItem[] {
  return cls.features
    .filter((f) => f.roll || f.uses !== undefined)
    .map((f) => {
      const uses = usesOf(f, scores);
      return {
        kind: 'ability',
        name: tr(f.name, lang).slice(0, 80),
        qty: 1,
        note: '',
        roll: f.roll ?? '',
        uses,
        usesMax: uses,
      };
    });
}

function breathItem(c: ChargenChoice, scores: Scores, lang: Lang): SheetItem | null {
  if (!c.ancestry) return null;
  const a = ANCESTRIES[c.ancestry];
  const dc = 8 + abilityModifier(scores.con) + PROF;
  const save = a.save === 'dex' ? (lang === 'en' ? 'Dex' : 'GE') : lang === 'en' ? 'Con' : 'KO';
  const note =
    lang === 'en'
      ? `${tr(a.area, lang)}, ${save} save DC ${dc}, half on success; once per short rest.`
      : `${tr(a.area, lang)}, ${save}-Rettungswurf SG ${dc}, halb bei Erfolg; 1× je kurzer Rast.`;
  return {
    kind: 'ability',
    name: lang === 'en' ? 'Breath Weapon' : 'Odemwaffe',
    qty: 1,
    note,
    roll: '2d6',
    uses: 1,
    usesMax: 1,
    damageType: a.type,
  };
}

function spellItems(c: ChargenChoice, lang: Lang, edition: Edition, book: Rulebook): SheetItem[] {
  const sp = fromBook(book.species, c.species);
  const keys = [
    ...c.cantrips,
    ...(sp.cantrip ? [sp.cantrip] : []),
    ...(c.speciesCantrip ? [c.speciesCantrip] : []),
    ...c.spells,
  ];
  return [...new Set(keys)]
    .map((key) => spellByKey(edition, key, book.custom))
    .filter((e): e is CompendiumEntry => Boolean(e))
    .map((e) => entryItem(e, 1, lang));
}

/** Merkmale eines eigenen Hintergrunds auf Stufe 1. */
export const backgroundTraits = (book: Rulebook, ref: string): string[] =>
  (book.ownBackgrounds.find((b) => b.ref === ref)?.build.features ?? [])
    .filter((f) => f.level === CHARGEN_LEVEL)
    .map((f) => f.name);

function featuresText(c: ChargenChoice, lang: Lang, book: Rulebook): string {
  const sp = fromBook(book.species, c.species);
  const bg = fromBook(book.backgrounds, c.background);
  const lines = [
    ...sp.traits.map((t) => {
      const a = c.ancestry ? ANCESTRIES[c.ancestry] : null;
      // Drachenblütige: Abstammung mit Farbe und Schadensart.
      return a && t === sp.traits[0]
        ? `${tr(t, lang)}: ${tr(a.name, lang)} (${DAMAGE_TYPE_NAMES[lang][a.type]})`
        : tr(t, lang);
    }),
    ...fromBook(book.classes, c.cls).create.features.map((f) => tr(f.name, lang)),
    ...(bg.feature ? [tr(bg.feature, lang)] : []),
    ...backgroundTraits(book, c.background),
  ];
  return [...new Set(lines)].join('\n');
}

function proficiencyText(
  c: ChargenChoice,
  skills: readonly SkillKey[],
  lang: Lang,
  book: Rulebook,
): string {
  const exp = c.expertise ?? [];
  const skillNames = skills.map(
    (s) => tr(SKILL_NAMES[s], lang) + (exp.includes(s) ? ' (Expertise)' : ''),
  );
  return [
    tr(fromBook(book.classes, c.cls).create.profs, lang),
    `${lang === 'en' ? 'Skills' : 'Fertigkeiten'}: ${skillNames.join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function firstSlots(
  edition: Edition,
  classText: string,
  book: Rulebook = srdBook(),
): Values {
  const out: Values = {};
  expectedSlots(edition, parseClasses(classText, book)).forEach((n, i) => {
    if (n > 0) {
      out[slotMaxKey(i + 1)] = n;
      out[slotKey(i + 1)] = n;
    }
  });
  return out;
}

function speciesLabel(c: ChargenChoice, lang: Lang, book: Rulebook): string {
  const name = tr(fromBook(book.species, c.species).name, lang);
  return c.ancestry ? `${name} (${tr(ANCESTRIES[c.ancestry].name, lang)})` : name;
}

export interface BuiltCharacter {
  values: Values;
  items: SheetItem[];
}

/** Fertiger Bogen Stufe 1 aus der Wahl; prüft vorher (ChargenError). */
export function buildCharacter(
  c: ChargenChoice,
  lang: Lang = 'de',
  edition: Edition = DEFAULT_EDITION,
  book: Rulebook = srdBook(),
): BuiltCharacter {
  validateChoice(c, edition, book);
  const sp = fromBook(book.species, c.species);
  const bg = fromBook(book.backgrounds, c.background);
  const { create: cls, die, name: clsName } = fromBook(book.classes, c.cls);
  const scores = finalScores(c, book);
  const mod = (k: AsiAbility) => abilityModifier(scores[k]);
  const skills = [...grantedSkills(c, book), ...c.skills];
  const exp = c.expertise ?? [];
  const classText = `${tr(clsName, lang)} ${CHARGEN_LEVEL}`;
  const hp = Math.max(1, die + mod('con') + (sp.hpPerLevel ?? 0) * CHARGEN_LEVEL);
  const resist = sp.resist ?? (c.ancestry ? ANCESTRIES[c.ancestry].type : undefined);
  const bgName =
    c.background === 'custom' && c.backgroundName ? c.backgroundName : tr(bg.name, lang);

  const values: Values = {
    class: classText,
    species: speciesLabel(c, lang, book),
    background: bgName,
    ...(c.alignment ? { alignment: c.alignment } : {}),
    xp: 0,
    ...scores,
    ...Object.fromEntries(cls.saves.map((k) => [SAVE_FIELD[k], mod(k) + PROF])),
    ...Object.fromEntries(
      skills.map((s) => [s, mod(SKILL_ABILITY[s]) + PROF * (exp.includes(s) ? 2 : 1)]),
    ),
    speed: sp.speed,
    ...(sp.darkvision ? { darkvision: sp.darkvision } : {}),
    hpMax: hp,
    hp,
    hitDice: `${CHARGEN_LEVEL}${lang === 'en' ? 'd' : 'W'}${die}`,
    prof: PROF,
    ...(resist ? { dmgResist: DAMAGE_TYPE_NAMES[lang][resist] } : {}),
    skills: proficiencyText(c, skills, lang, book),
    languages: [sp.languages, ...(bg.languages ? [bg.languages] : [])]
      .map((l) => tr(l, lang))
      .filter(Boolean)
      .join(', '),
    features: featuresText(c, lang, book),
    gold: bg.gold,
    ...firstSlots(edition, classText, book),
    acAuto: true,
  };

  const gear = gearItems([...cls.packs[c.pack].items, ...bg.items], lang, edition, book.custom);
  const breath = breathItem(c, scores, lang);
  const base = [
    ...equipFirst(gear),
    ...featureItems(cls, scores, lang),
    ...(breath ? [breath] : []),
    ...spellItems(c, lang, edition, book),
  ];
  const gained = gainFeatures(base, book, edition, null, values, lang);
  const sheet = applyOwnRules({ values, items: gained }, book);
  return { values: { ...sheet.values, ac: computeAc(sheet).ac }, items: sheet.items };
}
