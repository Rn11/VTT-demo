import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier } from './sheets';
import { DAMAGE_TYPE_NAMES } from './damage';
import { srdEntry } from './compendium-i18n';
import { srdKeyOf } from './compendium-edition';
import { DEFAULT_EDITION, type Edition } from './edition';
import { classSpells } from './spell-classes-2024';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { localizeEntry } from './compendium-i18n';
import { DND_CLASSES, DND_CLASS_KEYS, type DndClassKey, type Name } from './levelup-data';
import { expectedSlots, parseClasses } from './levelup';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';
import { armorOf, computeAc } from './armor';
import { slotKey, slotMaxKey } from './uses';
import {
  ANCESTRIES,
  ANCESTRY_KEYS,
  BACKGROUNDS,
  BACKGROUND_KEYS,
  CHARGEN_CLASSES,
  GEAR,
  SAVE_FIELD,
  SKILL_ABILITY,
  SKILL_KEYS,
  SKILL_NAMES,
  SPECIES,
  SPECIES_KEYS,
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
/** 4W6, niedrigster Würfel fällt weg; sechs Werte in einem Wurf. */
export const ABILITY_ROLL_EXPRESSION = Array.from({ length: 6 }, () => '4d6kh3').join('+');
export const ROLL_MIN = 3;
export const ROLL_MAX = 18;
export const SCORE_CAP = 20;
export const CHARGEN_LEVEL = 1;
const PROF = 2;
export const ABILITY_METHODS = ['standard', 'pointBuy', 'roll'] as const;
export type AbilityMethod = (typeof ABILITY_METHODS)[number];
const SPELL_NAME_MAX = 40;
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
  species: z.enum(SPECIES_KEYS),
  ancestry: z.enum(ANCESTRY_KEYS).optional(),
  /** Halbelf: zwei Attribute mit +1. */
  speciesBonus: z.array(z.enum(ASI_ABILITIES)).max(2).optional(),
  speciesSkills: skillList(2).optional(),
  /** Hochelf: Zaubertrick aus der Magierliste. */
  speciesCantrip: z.string().min(1).max(SPELL_NAME_MAX).optional(),
  cls: z.enum(DND_CLASS_KEYS),
  background: z.enum(BACKGROUND_KEYS),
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
  /** Fertigen Stufe-1-Bogen (D&D 5e) anlegen; Spieler nur für sich selbst. */
  z.object({
    type: z.literal('character.build'),
    name: z.string().trim().min(1).max(120),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: chargenChoiceSchema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export type ChargenErrorCode =
  'chargenScores' | 'chargenChoice' | 'chargenSkills' | 'chargenSpells';

export class ChargenError extends Error {
  constructor(public readonly code: ChargenErrorCode) {
    super(code);
  }
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const distinct = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;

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
export function finalScores(c: Pick<ChargenChoice, 'species' | 'speciesBonus' | 'scores'>): Scores {
  const sp = SPECIES[c.species];
  const free = sp.freeBonus ? (c.speciesBonus ?? []) : [];
  const out = { ...c.scores };
  for (const k of ASI_ABILITIES) {
    const plus = (sp.bonus[k] ?? 0) + (free.includes(k) ? 1 : 0);
    out[k] = Math.min(SCORE_CAP, out[k] + plus);
  }
  return out;
}

/** Vorschlag: Werte absteigend auf die wichtigsten Attribute der Klasse verteilen. */
export function suggestScores(cls: DndClassKey, values: readonly number[]): Scores {
  const order = [
    ...CHARGEN_CLASSES[cls].primary,
    ...ASI_ABILITIES.filter((k) => !CHARGEN_CLASSES[cls].primary.includes(k)),
  ];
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
): SkillKey[] {
  const sp = SPECIES[c.species];
  const bg = BACKGROUNDS[c.background];
  return [
    ...(sp.skills ?? []),
    ...(sp.freeSkills ? (c.speciesSkills ?? []) : []),
    ...bg.skills,
    ...(bg.freeSkills ? (c.backgroundSkills ?? []) : []),
  ];
}

export const classSkillOptions = (cls: DndClassKey): readonly SkillKey[] =>
  CHARGEN_CLASSES[cls].skills ?? SKILL_KEYS;

/** Zauber der Klassenliste mit Grad (0 = Zaubertricks, 1 = Grad 1). */
export function classSpellOptions(
  edition: Edition,
  cls: DndClassKey,
  level: 0 | 1,
): CompendiumEntry[] {
  if (!CHARGEN_CLASSES[cls].spells) return [];
  return classSpells(edition, cls)
    .map((key) => srdEntry('s', key, edition))
    .filter((e): e is CompendiumEntry => e?.level === level);
}

/** Zaubertricks für den Hochelfen (Magierliste). */
export const elfCantripOptions = (edition: Edition): CompendiumEntry[] =>
  classSpellOptions(edition, 'wizard', 0);

const keyOf = (e: CompendiumEntry) => srdKeyOf(e.id);

/** Wie viele Zaubertricks/Zauber die Klasse auf Stufe 1 wählt (begrenzt auf die Auswahl). */
export function spellCounts(
  edition: Edition,
  cls: DndClassKey,
  scores: Scores,
): { cantrips: number; spells: number } {
  const sp = CHARGEN_CLASSES[cls].spells;
  if (!sp) return { cantrips: 0, spells: 0 };
  const n =
    sp.prep === 'prepared' ? Math.max(1, abilityModifier(scores[sp.ability]) + 1) : sp.spells;
  return {
    cantrips: Math.min(sp.cantrips, classSpellOptions(edition, cls, 0).length),
    spells: Math.min(n, classSpellOptions(edition, cls, 1).length),
  };
}

// ---------------------------------------------------------------------------------------------
// Prüfung

function checkSpecies(c: ChargenChoice, edition: Edition) {
  const sp = SPECIES[c.species];
  if (Boolean(sp.ancestry) !== Boolean(c.ancestry)) throw new ChargenError('chargenChoice');
  const bonus = c.speciesBonus ?? [];
  if (sp.freeBonus) {
    if (bonus.length !== sp.freeBonus || !distinct(bonus)) throw new ChargenError('chargenChoice');
    if (bonus.some((k) => (sp.bonus[k] ?? 0) > 0)) throw new ChargenError('chargenChoice');
  } else if (bonus.length) throw new ChargenError('chargenChoice');
  const elf = elfCantripOptions(edition).map(keyOf);
  if (sp.wizardCantrip ? !elf.includes(c.speciesCantrip ?? '') : c.speciesCantrip)
    throw new ChargenError('chargenChoice');
}

function checkSkills(c: ChargenChoice) {
  const sp = SPECIES[c.species];
  const bg = BACKGROUNDS[c.background];
  const cls = CHARGEN_CLASSES[c.cls];
  if ((c.speciesSkills ?? []).length !== (sp.freeSkills ?? 0))
    throw new ChargenError('chargenSkills');
  if ((c.backgroundSkills ?? []).length !== bg.freeSkills) throw new ChargenError('chargenSkills');
  const granted = grantedSkills(c);
  const options = classSkillOptions(c.cls);
  if (c.skills.length !== cls.skillCount || !c.skills.every((s) => options.includes(s)))
    throw new ChargenError('chargenSkills');
  const all = [...granted, ...c.skills];
  if (!distinct(all)) throw new ChargenError('chargenSkills');
  const exp = c.expertise ?? [];
  if (exp.length !== (cls.expertise ?? 0) || !distinct(exp) || !exp.every((s) => all.includes(s)))
    throw new ChargenError('chargenSkills');
}

function checkSpells(c: ChargenChoice, scores: Scores, edition: Edition) {
  const counts = spellCounts(edition, c.cls, scores);
  const ok = (picked: readonly string[], level: 0 | 1, n: number) => {
    const options = classSpellOptions(edition, c.cls, level).map(keyOf);
    return picked.length === n && distinct(picked) && picked.every((k) => options.includes(k));
  };
  // Hochelf-Zaubertrick zählt nicht doppelt.
  const twice = c.speciesCantrip !== undefined && c.cantrips.includes(c.speciesCantrip);
  if (twice || !ok(c.cantrips, 0, counts.cantrips) || !ok(c.spells, 1, counts.spells))
    throw new ChargenError('chargenSpells');
}

/** Wirft ChargenError, wenn die Wahl nicht zu den Regeln passt. */
export function validateChoice(c: ChargenChoice, edition: Edition = DEFAULT_EDITION): void {
  if (!scoresValid(c.method, c.scores)) throw new ChargenError('chargenScores');
  if (c.background !== 'custom' && c.backgroundName) throw new ChargenError('chargenChoice');
  checkSpecies(c, edition);
  checkSkills(c);
  checkSpells(c, finalScores(c), edition);
}

// ---------------------------------------------------------------------------------------------
// Bogen bauen

function entryItem(e: CompendiumEntry, qty: number, lang: Lang): SheetItem {
  const local = localizeEntry(e, lang);
  const it = entryToSheetItem({ ...local, name: lang === 'en' ? e.nameEn || e.name : e.name });
  return { ...it, qty };
}

function gearItem([key, qty]: GearRow, lang: Lang, edition: Edition): SheetItem | null {
  const entry = srdEntry('i', key, edition);
  if (entry) return entryItem(entry, qty, lang);
  const name = GEAR[key];
  if (!name) return null;
  return { kind: 'item', name: tr(name, lang), qty, note: '', roll: '', uses: null, usesMax: null };
}

/** Ausrüstungszeilen als Inventar (Kompendium-Einträge mit Werten, sonst einfache Gegenstände). */
export function gearItems(
  rows: readonly GearRow[],
  lang: Lang,
  edition: Edition = DEFAULT_EDITION,
): SheetItem[] {
  return rows
    .map((row) => gearItem(row, lang, edition))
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

function spellItems(c: ChargenChoice, lang: Lang, edition: Edition): SheetItem[] {
  const sp = SPECIES[c.species];
  const keys = [
    ...c.cantrips,
    ...(sp.cantrip ? [sp.cantrip] : []),
    ...(c.speciesCantrip ? [c.speciesCantrip] : []),
    ...c.spells,
  ];
  return [...new Set(keys)]
    .map((key) => srdEntry('s', key, edition))
    .filter((e): e is CompendiumEntry => Boolean(e))
    .map((e) => entryItem(e, 1, lang));
}

function featuresText(c: ChargenChoice, lang: Lang): string {
  const sp = SPECIES[c.species];
  const bg = BACKGROUNDS[c.background];
  const lines = [
    ...sp.traits.map((t) => {
      const a = c.ancestry ? ANCESTRIES[c.ancestry] : null;
      // Drachenblütige: Abstammung mit Farbe und Schadensart.
      return a && t === sp.traits[0]
        ? `${tr(t, lang)}: ${tr(a.name, lang)} (${DAMAGE_TYPE_NAMES[lang][a.type]})`
        : tr(t, lang);
    }),
    ...CHARGEN_CLASSES[c.cls].features.map((f) => tr(f.name, lang)),
    ...(bg.feature ? [tr(bg.feature, lang)] : []),
  ];
  return [...new Set(lines)].join('\n');
}

function proficiencyText(c: ChargenChoice, skills: readonly SkillKey[], lang: Lang): string {
  const exp = c.expertise ?? [];
  const skillNames = skills.map(
    (s) => tr(SKILL_NAMES[s], lang) + (exp.includes(s) ? ' (Expertise)' : ''),
  );
  return [
    tr(CHARGEN_CLASSES[c.cls].profs, lang),
    `${lang === 'en' ? 'Skills' : 'Fertigkeiten'}: ${skillNames.join(', ')}`,
  ].join('\n');
}

export function firstSlots(edition: Edition, classText: string): Values {
  const out: Values = {};
  expectedSlots(edition, parseClasses(classText)).forEach((n, i) => {
    if (n > 0) {
      out[slotMaxKey(i + 1)] = n;
      out[slotKey(i + 1)] = n;
    }
  });
  return out;
}

function speciesLabel(c: ChargenChoice, lang: Lang): string {
  const name = tr(SPECIES[c.species].name, lang);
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
): BuiltCharacter {
  validateChoice(c, edition);
  const sp = SPECIES[c.species];
  const bg = BACKGROUNDS[c.background];
  const cls = CHARGEN_CLASSES[c.cls];
  const die = DND_CLASSES[c.cls].die;
  const scores = finalScores(c);
  const mod = (k: AsiAbility) => abilityModifier(scores[k]);
  const skills = [...grantedSkills(c), ...c.skills];
  const exp = c.expertise ?? [];
  const classText = `${tr(DND_CLASSES[c.cls].name, lang)} ${CHARGEN_LEVEL}`;
  const hp = Math.max(1, die + mod('con') + (sp.hpPerLevel ?? 0) * CHARGEN_LEVEL);
  const resist = sp.resist ?? (c.ancestry ? ANCESTRIES[c.ancestry].type : undefined);
  const bgName =
    c.background === 'custom' && c.backgroundName ? c.backgroundName : tr(bg.name, lang);

  const values: Values = {
    class: classText,
    species: speciesLabel(c, lang),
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
    skills: proficiencyText(c, skills, lang),
    languages: [sp.languages, ...(bg.languages ? [bg.languages] : [])]
      .map((l) => tr(l, lang))
      .join(', '),
    features: featuresText(c, lang),
    gold: bg.gold,
    ...firstSlots(edition, classText),
    acAuto: true,
  };

  const gear = gearItems([...cls.packs[c.pack].items, ...bg.items], lang, edition);
  const breath = breathItem(c, scores, lang);
  const items = [
    ...equipFirst(gear),
    ...featureItems(cls, scores, lang),
    ...(breath ? [breath] : []),
    ...spellItems(c, lang, edition),
  ];
  return { values: { ...values, ac: computeAc({ values, items }).ac }, items };
}
