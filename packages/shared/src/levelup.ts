import { z } from 'zod';
import { handShape } from './hand-schema';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldNumber, getTemplate } from './sheets';
import { CHARACTER_LEVEL_MAX, characterLevel } from './upcast';
import { SPELL_LEVEL_MAX, slotKey, slotMaxKey, spellSlots } from './uses';
import {
  ASI_NAME,
  BOON_NAME,
  DND_CLASSES,
  DND_CLASS_KEYS,
  SLOT_TABLE,
  pactSlots,
  type DndClassKey,
  type Name,
} from './levelup-data';
import {
  AsiCapError,
  applyAsi,
  asiChoiceSchema,
  type AbilityChange,
  type AsiChoice,
  type AsiResult,
} from './asi';
import { DRACONIC_HP_PER_LEVEL, SUBCLASS_MAX_CHARS, type Subclass } from './subclasses';
import { classRows, isSrdSubclass, subclassData, type ClassRows } from './levelup-data-2024';
import { ALERT_KEY, FeatError, applyFeat, freeSpell } from './feats-2024';
import { SPECIES_LEVELS } from './species-2024';
import {
  SWAP_CLASSES,
  isSwappable,
  levelUpSpellOptions,
  pickedSpells,
  spellItem,
  spellPicks,
  swappedSpell,
  type SpellPicks,
  type SpellSwap,
} from './levelup-spells';
import { srdEntry } from './compendium-i18n';
import { spellLists } from './class-spells';
import { withOwnRules } from './own-rules-of';
import type { BuildFeature } from './builds';
import {
  ownClassOf,
  ownSpeciesOf,
  ownSubclassOf,
  srdBook,
  type BookClass,
  type Rulebook,
} from './rulebook';
import { DEFAULT_EDITION, rulesOf, sheetEdition, type Edition } from './edition';
import { alwaysPreparedKeys, freeCasts } from './domain-spells';
import { CLASS_OPTIONS, CLASS_OPTION_KEYS } from './chargen-2024-data';
import { SKILL_KEYS } from './chargen-data';
import { FIGHTING_STYLES } from './fighting-style-keys';
import { landLevel, landOf, landSpells, lentItem } from './lent-spells';
import { NO_OFFER, applyGains, type GainChoice, type GainOffer } from './levelup-gains';
import { bareValues, isOrder, orderValues, ordersOf } from './order-bonus';
import type { CompendiumEntry } from './compendium';

export * from './levelup-data';
export * from './subclasses';
export * from './asi';
export * from './levelup-spells';
export * from './levelup-data-2024';
export * from './feats-2024';
export * from './species-2024';

/**
 * Geführter Stufenaufstieg. D&D 5e: Klasse wählen (auch Mehrfachklasse), TP per Wurf oder
 * Durchschnitt, Übungsbonus samt geübter Würfe, Zauberplätze, neue Klassenmerkmale.
 * Shadowdark: Stufe + TP. Der Client zeigt die Vorschau, der Server würfelt und speichert.
 */

export const LEVEL_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e', 'shadowdark']);
export const HIT_DICE = [4, 6, 8, 10, 12] as const;
export type HitDie = (typeof HIT_DICE)[number];
export type HpMode = 'roll' | 'average' | 'fixed';
export const HP_FIXED_MAX = 99;
const SPELL_KEY_MAX = 64;
/** Verweis auf eine Klasse, ein Volk oder einen Hintergrund (SRD-Schlüssel oder `own:…`). */
export const REF_MAX = 80;
const SPELL_PICKS_MAX = 12;
const SPELL_NAME_MAX = 80;
const GAIN_PICKS_MAX = 3;

/** Entscheidungen eines Aufstiegs, auch je Stufe beim höheren Einstieg (start-level.ts). */
export const levelChoiceShape = {
  /** SRD-Klasse oder eigene (`own:<Kennung>`). */
  cls: z.string().min(1).max(REF_MAX).optional(),
  /** Unterklasse (SRD-Name oder eigene), kommt in Klammern hinter die Klasse. */
  sub: z
    .string()
    .trim()
    .min(1)
    .max(SUBCLASS_MAX_CHARS)
    .regex(/^[^()\n\r/,;]+$/)
    .optional(),
  asi: asiChoiceSchema.optional(),
  /** Neue Zaubertricks/Zauber (Kompendium-Schlüssel ohne `srd-s-`). */
  spells: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(SPELL_PICKS_MAX).optional(),
  /** Zauber tauschen (Klassen: SWAP_CLASSES). */
  swap: z
    .object({
      out: z.string().trim().min(1).max(SPELL_NAME_MAX),
      in: z.string().min(1).max(SPELL_KEY_MAX),
    })
    .optional(),
  /** Wahl aus den Klassenmerkmalen der Stufe (levelup-gains.ts). */
  gains: z
    .object({
      skills: z.array(z.enum(SKILL_KEYS)).max(GAIN_PICKS_MAX),
      expertise: z.array(z.enum(SKILL_KEYS)).max(GAIN_PICKS_MAX),
      style: z.enum(FIGHTING_STYLES),
      styleCantrips: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(GAIN_PICKS_MAX),
      option: z.enum(CLASS_OPTION_KEYS),
      discoveries: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(GAIN_PICKS_MAX),
      discoverySwap: z.object({
        out: z.string().trim().min(1).max(SPELL_NAME_MAX),
        in: z.string().min(1).max(SPELL_KEY_MAX),
      }),
    })
    .partial()
    .optional(),
};

export const levelUpMessages = [
  /** Eigener Bogen (SL: alle) steigt eine Stufe auf. `cls` nur D&D 5e, `die` ohne SRD-Klasse. */
  z.object({
    type: z.literal('character.levelUp'),
    ...handShape,
    id: z.string().min(1).max(64),
    die: z
      .number()
      .int()
      .refine((d) => (HIT_DICE as readonly number[]).includes(d))
      .optional(),
    hp: z.enum(['roll', 'average', 'fixed']),
    hpFixed: z.number().int().min(0).max(HP_FIXED_MAX).optional(),
    lang: z.enum(['de', 'en']).optional(),
    ...levelChoiceShape,
  }),
] as const;

type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values'> & Partial<Pick<Character, 'items'>>;
type Lang = 'de' | 'en';

export class LevelUpError extends Error {
  constructor(
    readonly code:
      | 'levelUpMax'
      | 'levelUpUnsupported'
      | 'levelUpAsiCap'
      | 'levelUpSpells'
      | 'levelUpFeat'
      | 'levelUpChoice'
      | 'buildGone',
  ) {
    super(code);
  }
}

/** Abschnitt im Feld „Klasse & Stufe“, z. B. „Magier (Hervorrufung) 5“. */
export interface ClassPart {
  label: string;
  key: DndClassKey | null;
  /** Eigene Klasse aus dem Kompendium (dann ist `key` null). */
  own?: BookClass;
  level: number;
}

/** Eintrag im Regelbuch; null = unbekannte Klasse. */
const bookClass = (book: Rulebook, p: ClassPart): BookClass | null =>
  p.own ?? (p.key ? book.classes[p.key]! : null);

/** SRD-Klasse, deren Zauberplätze und Zauberzahlen gelten; null = zaubert nicht. */
export function castKey(p: ClassPart): DndClassKey | null {
  if (p.own) return p.own.cast?.like ?? null;
  return p.key && DND_CLASSES[p.key].caster !== 'none' ? p.key : null;
}

/** Attributsmodifikator für die Zahl der Zauber; eigene Klassen nennen ihr Zauberattribut selbst. */
export const castMod =
  (p: ClassPart, values: Values) =>
  (a: string): number =>
    abilityModifier(fieldNumber(values[p.own?.cast?.ability ?? a]) ?? 10);

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];

/** SRD-Klasse an einem Wort der Bezeichnung erkennen; die Unterklasse in Klammern zählt nicht. */
export function classKeyOf(label: string): DndClassKey | null {
  const words = label
    .replace(/\([^)]*\)/g, ' ')
    .toLocaleLowerCase()
    .split(/[\s()\-–]+/);
  return DND_CLASS_KEYS.find((k) => words.some((w) => DND_CLASSES[k].match.test(w))) ?? null;
}

/** „Kämpfer 3 / Magier 2“ → Abschnitte. Ohne Zahl zählt ein einzelner Abschnitt als Stufe 1. */
/** An „/“, „,“, „;“ trennen, aber nicht in Klammern („Kleriker (Leben/Licht) 3“). */
function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[/,;]/.test(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  return [...out, cur];
}

export function parseClasses(text: string, book?: Rulebook): ClassPart[] {
  const parts = splitTopLevel(text)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s): ClassPart => {
      const m = /^(.*?)\s*(\d+)\s*$/.exec(s);
      const label = (m ? m[1]! : s).trim();
      const own = book && ownClassOf(book, label);
      const level = m ? Number(m[2]) : 0;
      return own ? { label, key: null, own, level } : { label, key: classKeyOf(label), level };
    });
  if (parts.length > 0 && parts.every((p) => p.level === 0)) parts[0] = { ...parts[0]!, level: 1 };
  return parts;
}

export function formatClasses(parts: readonly ClassPart[]): string {
  return parts.map((p) => (p.level > 0 ? `${p.label} ${p.level}`.trim() : p.label)).join(' / ');
}

/** Klassenabschnitte nach dem Aufstieg; `cls` = Klasse, die eine Stufe bekommt. */
export function bumpClasses(
  parts: readonly ClassPart[],
  cls: BookClass | undefined,
  oldLevel: number,
  lang: Lang,
): { parts: ClassPart[]; index: number } {
  if (cls) {
    const i = parts.findIndex((p) => (p.own?.ref ?? p.key) === cls.ref);
    if (i >= 0)
      return { parts: parts.map((p, j) => (j === i ? { ...p, level: p.level + 1 } : p)), index: i };
    const fresh = { label: tr(cls.name, lang), key: cls.srd, ...(cls.srd ? {} : { own: cls }) };
    // Leeres Feld: wird zur gewählten Klasse; Unbekanntes (Eigenbau) bleibt, neue Klasse kommt dazu.
    if (parts.length === 0) return { parts: [{ ...fresh, level: oldLevel + 1 }], index: 0 };
    return { parts: [...parts, { ...fresh, level: 1 }], index: parts.length };
  }
  const i = parts.map((p) => p.level > 0).lastIndexOf(true);
  if (i < 0) return { parts: [{ label: '', key: null, level: oldLevel + 1 }], index: 0 };
  return { parts: parts.map((p, j) => (j === i ? { ...p, level: p.level + 1 } : p)), index: i };
}

/** Übungsbonus D&D 5e. */
export const profBonus = (level: number): number => 2 + Math.floor((Math.max(level, 1) - 1) / 4);

/** Erwartete Zauberplätze (Grad 1–9) nach SRD, inkl. Mehrfachklassen und Paktmagie. */
export function expectedSlots(edition: Edition, parts: readonly ClassPart[]): number[] {
  const out = Array.from({ length: SPELL_LEVEL_MAX }, () => 0);
  const casters = parts.flatMap((p) => {
    const key = castKey(p);
    const { caster } = key ? DND_CLASSES[key] : { caster: 'none' };
    return caster === 'full' || caster === 'half' ? [{ caster, level: p.level }] : [];
  });
  const up = rulesOf(edition).halfCasterUp;
  const half = (level: number) =>
    up || (casters.length === 1 && level >= 2) ? Math.ceil(level / 2) : Math.floor(level / 2);
  const casterLevel = casters.reduce(
    (sum, p) => sum + (p.caster === 'full' ? p.level : half(p.level)),
    0,
  );
  (SLOT_TABLE[Math.min(casterLevel, CHARACTER_LEVEL_MAX)] ?? []).forEach((n, i) => (out[i] = n));
  for (const p of parts) {
    const pact = castKey(p) === 'warlock' ? pactSlots(p.level) : null;
    if (pact) out[pact[1] - 1]! += pact[0];
  }
  return out;
}

export interface SlotChange {
  level: number;
  from: number;
  to: number;
}

/** Unterklasse eines Abschnitts: SRD (mit Merkmalen), eigene (Platzhalter) oder keine. */
export type SubState =
  | { kind: 'none' }
  | { kind: 'srd' | 'custom'; name: string; chosen: boolean }
  /** Aus dem eigenen Material. */
  | { kind: 'own'; name: string; chosen: boolean; features: readonly BuildFeature[] };
const NO_SUB: SubState = { kind: 'none' };

const subText = (label: string) => /\(([^)]*)\)/.exec(label)?.[1]?.trim() ?? '';

export function subclassOf(part: ClassPart, chosen = false, book: Rulebook = srdBook()): SubState {
  const name = subText(part.label);
  const cls = bookClass(book, part);
  if (!cls || !name) return NO_SUB;
  const own = ownSubclassOf(book, cls, name);
  if (own) return { kind: 'own', name, chosen, features: own.build.features };
  if (!part.key) return { kind: 'custom', name, chosen };
  return { kind: isSrdSubclass(part.key, name) ? 'srd' : 'custom', name, chosen };
}

/** Stufe, ab der die Klasse eine Unterklasse wählt. */
const subLevelOf = (rows: ClassRows): number =>
  Math.min(...rows.features.filter(([, f]) => f === 'sub').map(([l]) => l));
export const firstSubLevel = (edition: Edition, key: DndClassKey): number =>
  subLevelOf(classRows(edition, key));

/** Neue Klassenmerkmale einer Klassenstufe (mit Unterklasse, falls bekannt). */
export function classFeatures(
  edition: Edition,
  key: DndClassKey,
  level: number,
  lang: Lang,
  sub: SubState = NO_SUB,
): string[] {
  return featureNames(classRows(edition, key), subclassData(edition, key), level, lang, sub);
}

function featureNames(
  c: ClassRows,
  srd: Pick<Subclass, 'features'> | null,
  level: number,
  lang: Lang,
  sub: SubState,
): string[] {
  const firstSub = subLevelOf(c);
  const head = sub.kind === 'none' ? [] : [`${tr(c.sub, lang)}: ${sub.name}`];
  const own = (srd?.features ?? []).filter(([l]) => l === level).map(([, n]) => tr(n, lang));
  const rows = c.features.filter(([l]) => l === level);
  const hasSubRow = rows.some(([, f]) => f === 'sub');
  const out = rows.flatMap(([, f]) => {
    if (f === 'asi') return [tr(ASI_NAME, lang)];
    if (f === 'boon') return [tr(BOON_NAME, lang)];
    if (f !== 'sub') return [tr(f, lang)];
    if (sub.kind === 'own') return [];
    if (sub.kind === 'none' && level === firstSub)
      return [lang === 'en' ? `Choose ${c.sub[1]}` : `${c.sub[0]} wählen`];
    const first = sub.kind !== 'none' && (sub.chosen || level === firstSub) ? head : [];
    if (sub.kind === 'srd') return [...first, ...own];
    return [...first, lang === 'en' ? `${c.sub[1]} feature` : `Merkmal: ${c.sub[0]}`];
  });
  if (sub.kind === 'own') {
    const from = sub.chosen ? 1 : level;
    const names = sub.features.filter((f) => f.level >= from && f.level <= level);
    const first = sub.chosen || level === firstSub ? head : [];
    return [...out, ...first, ...names.map((f) => f.name)];
  }
  return sub.kind !== 'none' && sub.chosen && !hasSubRow ? [...head, ...out] : out;
}

export interface LevelUpPlan {
  /** Gesamtstufe vorher/nachher. */
  from: number;
  to: number;
  /** Klasse, die aufsteigt (null = unbekannt), und deren neue Stufe. */
  cls: BookClass | null;
  classLevel: number;
  /** Trefferwürfel und KO-Modifikator (Shadowdark: 0). */
  die: HitDie;
  conMod: number;
  prof: { from: number; to: number } | null;
  slots: SlotChange[];
  features: string[];
  /** Unterklasse jetzt wählbar (Stufe erreicht, noch keine in Klammern). */
  subPick: boolean;
  /** Stufe, auf der die Klasse ihre Unterklasse wählt. */
  subLevel: number;
  /** Attributswerterhöhung auf dieser Klassenstufe. */
  asiPick: boolean;
  /** Statt der Attributswerterhöhung ist eine Epische Gabe dran (2024, Stufe 19). */
  boonPick: boolean;
  abilities: AbilityChange[];
  /** Zusätzliche TP: rückwirkend durch KO (in `values`); Drakonische Widerstandskraft, Zwerg. */
  hpRetro: number;
  hpBonus: number;
  /** Neue Zauber dieser Klassenstufe (null = keine Zauberklasse) und ihre Auswahl. */
  spellPick: SpellPicks | null;
  spellOptions: CompendiumEntry[];
  /** Neue Bogeneinträge: gewählte, eingetauschte und Domänen-/Eidzauber. */
  items: SheetItem[];
  /** Tausch möglich (Klasse mit bekannten Zaubern) und gewählter alter Zauber. */
  swapPick: boolean;
  swapOut: string | null;
  /** Name des eingetauschten Zaubers (steht auch in `items`). */
  swapIn: string | null;
  /** Wahl aus den Klassenmerkmalen dieser Stufe und die getauschte Entdeckung. */
  offer: GainOffer;
  discoverySwap: { out: string; in: string } | null;
  /** Vorhandene Zauber, die jetzt immer vorbereitet sind. */
  alwaysMark: string[];
  /** Bogenwerte ohne TP-Zuwachs. */
  values: Values;
}

const SHADOWDARK_DIE: readonly [RegExp, HitDie][] = [
  [/kämpfer|krieger|fighter/i, 8],
  [/priester|priest/i, 6],
  [/dieb|thief/i, 4],
  [/magier|zauberer|wizard/i, 4],
];

const DEFAULT_DIE: HitDie = 8;

function hitDiceText(parts: readonly ClassPart[], lang: Lang): string | null {
  const numbered = parts.filter((p) => p.level > 0);
  if (numbered.length === 0 || numbered.some((p) => !p.key && !p.own)) return null;
  const byDie = new Map<number, number>();
  for (const p of numbered) {
    const d = p.own?.die ?? DND_CLASSES[p.key!].die;
    byDie.set(d, (byDie.get(d) ?? 0) + p.level);
  }
  const w = lang === 'en' ? 'd' : 'W';
  return [...byDie]
    .sort((a, b) => b[0] - a[0])
    .map(([d, n]) => `${n}${w}${d}`)
    .join(' + ');
}

/** Geübte Würfe (Wert − Attributsmod = Übungsbonus bzw. doppelt) wachsen mit. */
function bumpProficient(values: Values, oldProf: number, delta: number): Values {
  const out: Values = {};
  for (const f of getTemplate('dnd5e').sections.flatMap((s) => s.fields)) {
    if (!f.base || (f.key === 'init' && values[ALERT_KEY] !== true)) continue;
    const v = fieldNumber(values[f.key]);
    if (v === null) continue;
    const diff = v - abilityModifier(fieldNumber(values[f.base]) ?? 10);
    if (diff === oldProf) out[f.key] = v + delta;
    else if (diff === 2 * oldProf) out[f.key] = v + 2 * delta;
  }
  const dc = fieldNumber(values['spellDc']);
  if (dc !== null) out['spellDc'] = dc + delta;
  return out;
}

function slotValues(
  edition: Edition,
  before: Values,
  oldParts: ClassPart[],
  newParts: ClassPart[],
) {
  const now = spellSlots(before);
  const was = expectedSlots(edition, oldParts);
  const next = expectedSlots(edition, newParts);
  const values: Values = {};
  const changes: SlotChange[] = [];
  for (let g = 1; g <= SPELL_LEVEL_MAX; g++) {
    const cur = now.find((s) => s.level === g);
    const from = cur?.max ?? 0;
    // Leerer Bogen: Tabelle übernehmen; sonst nur Unterschied (eigene Änderungen bleiben).
    const to = now.length === 0 ? next[g - 1]! : Math.max(0, from + next[g - 1]! - was[g - 1]!);
    if (to === from) continue;
    changes.push({ level: g, from, to });
    values[slotMaxKey(g)] = to;
    values[slotKey(g)] = Math.min(to, Math.max(0, (cur?.left ?? 0) + to - from));
  }
  return { values, changes };
}

function appendFeatures(text: unknown, head: string, features: string[]): string {
  const prev = typeof text === 'string' ? text.trimEnd() : '';
  const line = `${head}: ${features.join(', ')}`;
  return prev ? `${prev}\n${line}` : line;
}

export interface LevelUpChoice {
  cls?: string;
  die?: number;
  sub?: string;
  asi?: AsiChoice;
  spells?: readonly string[];
  swap?: SpellSwap;
  gains?: GainChoice;
}

/** Höchster Platzgrad einer Klasse allein auf dieser Stufe (0 = keiner). */
export function maxSlotLevel(edition: Edition, key: DndClassKey, level: number): number {
  const slots = expectedSlots(edition, [{ label: '', key, level }]);
  return slots.reduce((m, n, i) => (n > 0 ? i + 1 : m), 0);
}

const NO_SPELLS = {
  spellPick: null,
  spellOptions: [],
  items: [] as SheetItem[],
  swapPick: false,
  swapOut: null,
  swapIn: null,
};

function spellsOf(
  edition: Edition,
  c: Sheet,
  part: ClassPart | null,
  choice: LevelUpChoice,
  lang: Lang,
  book: Rulebook,
) {
  const none = () => {
    if (choice.swap) throw new LevelUpError('levelUpSpells');
    return NO_SPELLS;
  };
  const key = part && castKey(part);
  if (!key) return none();
  const { level } = part;
  const mod = castMod(part, c.values);
  const table = spellPicks(edition, key, level, maxSlotLevel(edition, key, level), mod);
  const option = choice.gains?.option;
  const more = option ? (CLASS_OPTIONS[option].cantrips ?? 0) : 0;
  const pick = { ...table, cantrips: table.cantrips + more };
  const items = c.items ?? [];
  const cls = bookClass(book, part);
  const swapPick = SWAP_CLASSES[edition].has(key) && pick.maxLevel > 0 && items.some(isSwappable);
  if (pick.cantrips === 0 && pick.spells === 0 && pick.prepared === null && !swapPick)
    return none();
  const options = levelUpSpellOptions(
    edition,
    cls ? spellLists(cls) : key,
    pick.maxLevel,
    items,
    level,
    book.custom,
  );
  const chosen = pickedSpells(choice.spells ?? [], pick, options);
  if (!chosen) throw new LevelUpError('levelUpSpells');
  const swapIn = choice.swap ? swappedSpell(items, choice.swap, options, chosen) : null;
  if (choice.swap && (!swapPick || !swapIn)) throw new LevelUpError('levelUpSpells');
  return {
    spellPick: pick,
    spellOptions: options,
    items: [...chosen, ...(swapIn ? [swapIn] : [])].map((e) => spellItem(e, lang)),
    swapPick,
    swapOut: swapIn ? choice.swap!.out : null,
    swapIn: swapIn ? spellItem(swapIn, lang).name : null,
  };
}

const norm = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Immer vorbereitete Zauber der Klasse und ihrer SRD-Unterklasse bis zur Klassenstufe: vorhandene werden markiert,
 * fehlende kommen neu (immer vorbereitet) in den Bogen.
 */
function alwaysOf(
  edition: Edition,
  c: Sheet,
  key: DndClassKey | null,
  level: number,
  srd: boolean,
  lang: Lang,
) {
  if (!key) return { alwaysMark: [] as string[], alwaysItems: [] as SheetItem[] };
  const items = c.items ?? [];
  const alwaysMark: string[] = [];
  const alwaysItems: SheetItem[] = [];
  for (const k of alwaysPreparedKeys(edition, key, level, srd)) {
    const e = srdEntry('s', k, edition);
    if (!e) continue;
    const names = new Set([norm(e.name), norm(e.nameEn || e.name)]);
    const have = items.find((it) => it.kind === 'ability' && names.has(norm(it.name)));
    if (have && !have.alwaysPrepared) alwaysMark.push(have.name);
    else if (!have)
      alwaysItems.push(
        freeCasts(k, level)
          ? freeSpell(e, lang, freeCasts(k, level))
          : { ...spellItem(e, lang), prepared: true, alwaysPrepared: true },
      );
  }
  return { alwaysMark, alwaysItems };
}

/** Zirkelzauber des gewählten Landes, die der Bogen noch nicht hat (Vorhandene markiert `growLand`). */
function landItems(edition: Edition, c: Sheet, classText: string, lang: Lang, book: Rulebook) {
  const key = landOf(edition, c.values);
  if (!key) return [];
  const level = landLevel({ ...c, values: { ...c.values, class: classText } }, book);
  const have = new Set((c.items ?? []).map((it) => norm(it.name)));
  return landSpells(edition, key, level)
    .filter((e) => !have.has(norm(e.name)) && !have.has(norm(e.nameEn || e.name)))
    .map((e) => lentItem(e, 'land', lang));
}

/** Bogeneinträge nach dem Aufstieg: Tausch entfernen, Domänenzauber markieren, Neues anhängen. */
export function levelUpItems(
  old: readonly SheetItem[],
  plan: Pick<LevelUpPlan, 'items' | 'swapOut' | 'alwaysMark'> &
    Partial<Pick<LevelUpPlan, 'discoverySwap'>>,
): SheetItem[] {
  const out =
    plan.swapOut === null ? -1 : old.findIndex((it) => it.name === plan.swapOut && isSwappable(it));
  const mark = new Set(plan.alwaysMark);
  const lost = plan.discoverySwap
    ? old.findIndex((it) => it.lent?.by === 'discovery' && it.name === plan.discoverySwap!.out)
    : -1;
  const kept = old
    .filter((_, i) => i !== out && i !== lost)
    .map((it) =>
      mark.has(it.name) && it.kind === 'ability'
        ? { ...it, prepared: true, alwaysPrepared: true }
        : it,
    );
  return [...kept, ...plan.items];
}

/** Unterklasse in die Bezeichnung schreiben, wenn sie jetzt gewählt wird. */
function withSub(
  edition: Edition,
  part: ClassPart,
  sub: string | undefined,
  book: Rulebook,
): { part: ClassPart; pick: boolean; subLevel: number } {
  const cls = bookClass(book, part);
  const subLevel = cls ? subLevelOf(cls.rows(edition)) : Infinity;
  const pick = !subText(part.label) && part.level >= subLevel;
  const name = sub?.replace(/[()\n\r/,;]/g, '').trim();
  if (!pick || !name) return { part, pick, subLevel };
  return { part: { ...part, label: `${part.label} (${name})` }, pick, subLevel };
}

/** Attributswerterhöhung oder Talent; Talente aus der Liste bringen auch Einträge mit. */
function asiOf(
  edition: Edition,
  sheet: { values: Values; items: readonly SheetItem[] },
  choice: AsiChoice,
  at: Parameters<typeof applyFeat>[3],
  lang: Lang,
): AsiResult & { items: SheetItem[] } {
  try {
    if (!('pick' in choice))
      return { ...applyAsi(sheet.values, choice, at.oldLevel, at.prof, lang), items: [] };
    if (!rulesOf(edition).featList) throw new FeatError();
    return applyFeat(edition, sheet, choice, at, lang);
  } catch (err) {
    if (err instanceof AsiCapError) throw new LevelUpError('levelUpAsiCap');
    if (err instanceof FeatError) throw new LevelUpError('levelUpFeat');
    throw err;
  }
}

/** Vorschau und Bogenwerte (ohne TP) für eine Stufe mehr. */
export function planLevelUp(
  c: Sheet,
  choice: LevelUpChoice,
  lang: Lang = 'de',
  edition: Edition = DEFAULT_EDITION,
  book: Rulebook = srdBook(),
): LevelUpPlan {
  if (!LEVEL_TEMPLATES.has(c.templateId)) throw new LevelUpError('levelUpUnsupported');
  const from = characterLevel(c.values);
  if (from >= CHARACTER_LEVEL_MAX) throw new LevelUpError('levelUpMax');
  const pick = (HIT_DICE as readonly number[]).includes(choice.die ?? 0)
    ? (choice.die as HitDie)
    : null;

  if (c.templateId === 'shadowdark') {
    const cls = String(c.values['class'] ?? '');
    const die = pick ?? SHADOWDARK_DIE.find(([re]) => re.test(cls))?.[1] ?? DEFAULT_DIE;
    return {
      ...{ from, to: from + 1, cls: null, classLevel: from + 1, die, conMod: 0 },
      ...{ prof: null, slots: [], features: [], values: { level: from + 1 } },
      ...{
        subPick: false,
        subLevel: 0,
        asiPick: false,
        boonPick: false,
        abilities: [],
        hpRetro: 0,
        hpBonus: 0,
      },
      ...NO_SPELLS,
      ...{ alwaysMark: [], offer: NO_OFFER, discoverySwap: null },
    };
  }

  const oldParts = parseClasses(String(c.values['class'] ?? ''), book);
  const picked = choice.cls;
  if (picked !== undefined && !Object.hasOwn(book.classes, picked))
    throw new LevelUpError('buildGone');
  const bumped = bumpClasses(oldParts, picked ? book.classes[picked] : undefined, from, lang);
  const { index } = bumped;
  const to = bumped.parts.reduce((s, p) => s + p.level, 0);
  if (to > CHARACTER_LEVEL_MAX) throw new LevelUpError('levelUpMax');
  const subbed = withSub(edition, bumped.parts[index]!, choice.sub, book);
  const part = subbed.part;
  const parts = bumped.parts.map((p, i) => (i === index ? part : p));
  const key = part.key;
  const cls = bookClass(book, part);
  const die = cls?.die ?? pick ?? DEFAULT_DIE;
  const sub = subclassOf(part, part !== bumped.parts[index], book);
  const rows = cls?.rows(edition);
  const pickRow = (kind: 'asi' | 'boon') =>
    !!rows?.features.some(([l, f]) => l === part.level && f === kind);
  const boonPick = pickRow('boon');
  const asiPick = boonPick || pickRow('asi');
  const asiName = tr(boonPick ? BOON_NAME : ASI_NAME, lang);

  const oldProf = fieldNumber(c.values['prof']) ?? profBonus(from);
  const newProf = profBonus(to);
  // Gerechnet wird ohne den Bonus der Ordnungen; zum Schluss kommt er neu dazu.
  const bare = bareValues(c.values);
  const profValues = newProf > oldProf ? bumpProficient(bare, oldProf, newProf - oldProf) : {};
  const asi =
    asiPick && choice.asi
      ? asiOf(
          edition,
          { values: { ...bare, ...profValues }, items: c.items ?? [] },
          choice.asi,
          {
            ...{ oldLevel: from, prof: newProf, epic: boonPick },
            caster: parts.some((p) => castKey(p) !== null),
            custom: book.custom,
          },
          lang,
        )
      : null;
  const slots = cls ? slotValues(edition, c.values, oldParts, parts) : { values: {}, changes: [] };
  const known = [...(c.items ?? []), ...(asi?.items ?? [])];
  const always = alwaysOf(
    edition,
    { ...c, items: known },
    key,
    part.level,
    sub.kind === 'srd',
    lang,
  );
  const circle = landItems(edition, { ...c, items: known }, formatClasses(parts), lang, book);
  const given = [...always.alwaysItems, ...circle];
  const raised = { ...bare, ...profValues, ...asi?.values };
  // Ohne Regeln zur Klasse gibt es nichts zu wählen.
  if (!cls && Object.keys(choice.gains ?? {}).length) throw new LevelUpError('levelUpChoice');
  const gain = cls
    ? applyGains(
        // Schon Gewähltes steht nicht noch einmal zur Wahl.
        { templateId: c.templateId, values: raised, items: [...known, ...given] },
        {
          ...{ edition, cls, level: part.level, oldLevel: from, prof: newProf },
          ...{ srdSub: sub.kind === 'srd', chosen: sub.kind !== 'none' && sub.chosen },
          maxSlot: key ? maxSlotLevel(edition, key, part.level) : 0,
          sheets: [oldParts, parts].map((p) =>
            withOwnRules({ ...raised, class: formatClasses(p) }, book),
          ) as [Values, Values],
          custom: book.custom,
        },
        choice.gains ?? {},
        lang,
      )
    : null;
  const option = choice.gains?.option;
  const optionText = option
    ? `${tr(CLASS_OPTIONS[option].name, lang)} – ${tr(CLASS_OPTIONS[option].text, lang)}`
    : '';
  const optionLabel = option && gain?.offer.option ? tr(gain.offer.option.label, lang) : null;
  const classLines = (
    rows ? featureNames(rows, key && subclassData(edition, key), part.level, lang, sub) : []
  ).map((f) => {
    if (f === optionLabel) return `${f}: ${optionText}`;
    if (!asi || f !== asiName) return f;
    return choice.asi && 'plus' in choice.asi ? `${tr(ASI_NAME, lang)}: ${asi.text}` : asi.text;
  });
  const features = [...classLines, ...(gain?.lines ?? [])];
  if (option && !classLines.some((f) => f.includes(optionText))) features.push(optionText);
  const hitDice = hitDiceText(parts, lang);
  const head = lang === 'en' ? `Level ${part.level} ${part.label}` : `${part.label} ${part.level}`;
  const draconic = key === 'sorcerer' && sub.kind === 'srd';
  const species = ownSpeciesOf(book, c.values['species']);
  const hpBonus =
    (draconic ? DRACONIC_HP_PER_LEVEL * (sub.chosen ? part.level : 1) : 0) +
    (species?.build.hpPerLevel ?? SPECIES_LEVELS[sheetEdition(c)].hpPerLevel(c.values));
  const after = { ...raised, ...gain?.values };
  // Was ohnehin dazukommt, steht nicht mehr zur Wahl.
  const sheet = { ...c, values: after, items: [...known, ...given, ...(gain?.items ?? [])] };
  const spells = spellsOf(edition, sheet, cls ? part : null, choice, lang, book);

  const orders = [...ordersOf(c.values), ...(isOrder(option) ? [option] : [])];
  const values: Values = {
    ...profValues,
    ...asi?.values,
    ...gain?.values,
    ...orderValues(after, orders),
    ...slots.values,
    class: formatClasses(parts),
    ...(newProf !== oldProf || c.values['prof'] === undefined ? { prof: newProf } : {}),
    ...(hitDice ? { hitDice } : {}),
    ...(features.length ? { features: appendFeatures(c.values['features'], head, features) } : {}),
  };
  return {
    ...{ from, to, cls, classLevel: part.level, die },
    conMod: abilityModifier(fieldNumber(after['con']) ?? 10),
    prof: newProf !== oldProf ? { from: oldProf, to: newProf } : null,
    slots: slots.changes,
    features,
    ...{
      subPick: subbed.pick,
      subLevel: subbed.subLevel,
      asiPick,
      boonPick,
      abilities: [...(asi?.abilities ?? []), ...(gain?.abilities ?? [])],
    },
    ...{ hpRetro: (asi?.hpRetro ?? 0) + (gain?.hpRetro ?? 0), hpBonus },
    ...{ offer: gain?.offer ?? NO_OFFER, discoverySwap: gain?.swapped ?? null },
    ...spells,
    items: [...(asi?.items ?? []), ...(gain?.items ?? []), ...spells.items, ...given],
    alwaysMark: always.alwaysMark,
    values,
  };
}

/** Durchschnitt nach SRD: halber Würfel + 1. */
export const averageRoll = (die: number): number => die / 2 + 1;

/** TP-Zuwachs: Würfel (oder Durchschnitt/fester Wert) + KO, mindestens 1. */
export function hpGain(base: number, conMod: number): number {
  return Math.max(1, base + conMod);
}

/** TP-Werte nach dem Aufstieg. */
export function withHp(values: Values, gain: number): Values {
  const max = fieldNumber(values['hpMax']) ?? 0;
  const hp = fieldNumber(values['hp']);
  return { hpMax: max + gain, hp: hp === null ? max + gain : hp + gain };
}
