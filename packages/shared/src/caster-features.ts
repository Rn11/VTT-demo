import { z } from 'zod';
import { classLevel, ruleLevel } from './class-features';
import { crValue } from './compendium';
import { rulesOf, sheetEdition, stepValue, type Edition } from './edition';
import { KI_ACTIONS, KI_LEVEL } from './monk';
import { creatureKind, type CreatureKind } from './creature-kind';
import { parseClasses, subclassOf } from './levelup';
import { handShape } from './hand-schema';
import { HEAL_MAX_TARGETS, isHealPool } from './heal';
import { spellByLabel } from './metamagic';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { DndClassKey } from './levelup-data';
import { hasOwnRule, isRuleItem, ownRuleLevel, withoutOwnRules, type OwnRule } from './own-rules';
import type { Character, SheetItem } from './types';
import { SPELL_LEVEL_MAX, spellSlots } from './uses';

/**
 * Klassenmerkmale der Zauberwirkenden (D&D 5e, SRD 5.1): Zauberpunkte, Göttliche Macht, Ki,
 * Arkane und Natürliche Erholung, Geheiligte Waffe. Nutzungen zählt ein Eintrag im Bogen; fehlt er, legt ihn der erste Einsatz an.
 * Ausführung: server/casterFeatures.ts; Metamagie: metamagic.ts; Mönch: monk.ts.
 */

export const CASTER_POOLS = ['sorcery', 'ki', 'channel', 'recovery', 'natural'] as const;
export type CasterPool = (typeof CASTER_POOLS)[number];

type Sheet = Pick<Character, 'templateId' | 'values'>;
type Counted = Sheet & Pick<Character, 'items'>;

export const SORCERY_LEVEL = 2;
const CHANNEL_CLERIC = 2;
const CHANNEL_PALADIN = 3;

/** Göttliche Macht je Klasse und Regelstand des Bogens; mehrere Klassen zählen nicht zusammen. */
function channelUses(c: Sheet): number {
  const { channelCleric, channelPaladin } = rulesOf(sheetEdition(c)).uses;
  return Math.max(
    stepValue(channelCleric, ruleLevel(c, 'channelCleric')),
    stepValue(channelPaladin, ruleLevel(c, 'channelPaladin')),
  );
}

/** Hat der Bogen die SRD-Unterklasse dieser Klasse ab `min`? */
export const hasSubclass = (c: Sheet, key: DndClassKey, min: number): boolean =>
  c.templateId === 'dnd5e' &&
  parseClasses(String(c.values['class'] ?? '')).some(
    (p) => p.key === key && p.level >= min && subclassOf(p).kind === 'srd',
  );

/** Eid der Hingabe: Geheiligte Waffe, Unheilige vertreiben. */
export const isDevoted = (c: Sheet): boolean => hasSubclass(c, 'paladin', CHANNEL_PALADIN);

const from = (level: number, min: number): number => (level >= min ? level : 0);

const POOLS: Readonly<
  Record<
    CasterPool,
    {
      match: RegExp;
      rules: readonly OwnRule[];
      name: readonly [string, string];
      max: (c: Sheet) => number;
    }
  >
> = {
  sorcery: {
    match: /^(zauberpunkte|sorcery points|quelle der magie|font of magic)\b/i,
    rules: ['sorceryPoints'],
    name: ['Zauberpunkte', 'Sorcery Points'],
    max: (c) => from(ruleLevel(c, 'sorceryPoints'), SORCERY_LEVEL),
  },
  ki: {
    // Nicht „Ki-verstärkte Schläge“.
    match: /^(?:ki(?:-punkte| points)?|fokuspunkte|focus points)\s*(?:$|\()/i,
    rules: ['ki'],
    name: ['Ki', 'Ki'],
    max: (c) => from(ruleLevel(c, 'ki'), KI_LEVEL),
  },
  channel: {
    match: /^(göttliche macht|channel divinity)(?!:)/i,
    rules: ['channelCleric', 'channelPaladin'],
    name: ['Göttliche Macht fokussieren', 'Channel Divinity'],
    max: channelUses,
  },
  recovery: {
    match: /^(arkane erholung|arcane recovery)\b/i,
    rules: ['arcaneRecovery'],
    name: ['Arkane Erholung', 'Arcane Recovery'],
    max: (c) => (ruleLevel(c, 'arcaneRecovery') > 0 ? 1 : 0),
  },
  natural: {
    match: /^(natürliche erholung|natural recovery)\b/i,
    rules: ['naturalRecovery'],
    name: ['Natürliche Erholung', 'Natural Recovery'],
    max: (c) =>
      hasOwnRule(c.values, 'naturalRecovery') ||
      hasSubclass(c, 'druid', rulesOf(sheetEdition(c)).naturalRecoveryLevel)
        ? 1
        : 0,
  },
};

const isPool = (it: SheetItem, pool: CasterPool): boolean =>
  it.kind === 'ability' &&
  it.level === undefined &&
  isRuleItem(it, POOLS[pool].rules, POOLS[pool].match);

const poolIndex = (items: readonly SheetItem[], pool: CasterPool): number => {
  const counted = items.findIndex((it) => isPool(it, pool) && it.usesMax !== null);
  return counted >= 0 ? counted : items.findIndex((it) => isPool(it, pool));
};

/** Höchstzahl; bei eigenem Material gilt der Zähler des Merkmals. */
export function poolMax(c: Sheet & { items?: readonly SheetItem[] }, pool: CasterPool): number {
  const max = POOLS[pool].max(c);
  if (max <= 0 || !c.items || !POOLS[pool].rules.some((r) => hasOwnRule(c.values, r))) return max;
  return c.items[poolIndex(c.items, pool)]?.usesMax ?? max;
}

/** Übrige Nutzungen; ohne Zähler im Bogen voll. */
export function poolLeft(c: Counted, pool: CasterPool): number {
  const max = poolMax(c, pool);
  if (max <= 0) return 0;
  const it = c.items[poolIndex(c.items, pool)];
  return it && it.usesMax !== null ? (it.uses ?? 0) : max;
}

const entry = (pool: CasterPool, uses: number, max: number, lang: 'de' | 'en'): SheetItem => ({
  kind: 'ability',
  name: POOLS[pool].name[lang === 'en' ? 1 : 0],
  qty: 1,
  note: '',
  roll: '',
  uses,
  usesMax: max,
});

/** Vorrat ändern (negativ = ausgeben), nie unter 0 oder über das Höchste; legt den Zähler bei Bedarf an. */
export function changePool(
  c: Counted,
  pool: CasterPool,
  delta: number,
  lang: 'de' | 'en' = 'de',
): SheetItem[] {
  const at = poolIndex(c.items, pool);
  const it = c.items[at];
  const max = it?.usesMax ?? poolMax(c, pool);
  const uses = Math.min(max, Math.max(0, poolLeft(c, pool) + delta));
  if (!it) return [...c.items, entry(pool, uses, max, lang)];
  return c.items.map((x, i) => (i === at ? { ...x, uses, usesMax: max } : x));
}

/** Nur Klassen des SRD: Zähler aus eigenem Material legt `gainFeatures` an. */
const srdMax = (c: Sheet, pool: CasterPool): number =>
  POOLS[pool].max({ ...c, values: withoutOwnRules(c.values) });

/** Zähler nach einem Stufenaufstieg: neue Merkmale anlegen, Höchstzahlen anheben. */
export function levelCasterItems(
  items: readonly SheetItem[],
  before: Sheet,
  after: Sheet,
  lang: 'de' | 'en',
): SheetItem[] {
  return CASTER_POOLS.reduce<SheetItem[]>(
    (list, pool) => {
      const [was, now] = [srdMax(before, pool), srdMax(after, pool)];
      if (now <= was) return list;
      const at = poolIndex(list, pool);
      if (at < 0) return [...list, entry(pool, now, now, lang)];
      // Von Hand geänderte Höchstzahlen bleiben.
      return list.map((it, i) =>
        i === at && (it.usesMax === null || it.usesMax === was)
          ? { ...it, usesMax: now, uses: it.usesMax === null ? now : (it.uses ?? 0) + now - was }
          : it,
      );
    },
    [...items],
  );
}

// ---- Zauberpunkte und Zauberplätze ----

/** Zauberpunkte für einen neuen Platz, Grad 1–5; Mindeststufe: `createdSlotLevel` in edition.ts. */
export const SLOT_COST: readonly number[] = [2, 3, 5, 6, 7];
export const CREATED_SLOT_MAX = SLOT_COST.length;

/** Darf der Zauberer mit seiner Stufe einen Platz dieses Grads schaffen? */
export const maySlot = (edition: Edition, c: Sheet, level: number): boolean =>
  level <= CREATED_SLOT_MAX &&
  ruleLevel(c, 'sorceryPoints') >= (rulesOf(edition).createdSlotLevel[level - 1] ?? Infinity);

// ---- Arkane und Natürliche Erholung ----

/** Arkane Erholung (Magier), Natürliche Erholung (Druide, Zirkel des Landes). */
const RECOVERY_RULE = {
  recovery: 'arcaneRecovery',
  natural: 'naturalRecovery',
} as const satisfies Partial<Record<CasterPool, OwnRule>>;
export type RecoveryPool = keyof typeof RECOVERY_RULE;
export const RECOVERY_POOLS = ['recovery', 'natural'] as const satisfies readonly RecoveryPool[];

const RECOVERY_SLOT_MAX = 5;

/** Summe der Grade, die die Erholung zurückbringt: halbe Klassenstufe, aufgerundet. */
export const recoveryBudget = (c: Sheet, pool: RecoveryPool = 'recovery'): number =>
  Math.ceil(ruleLevel(c, RECOVERY_RULE[pool]) / 2);

/** Grade, die sich zurückholen lassen, mit der Zahl verbrauchter Plätze. */
export const recoverable = (
  c: Sheet,
  pool: RecoveryPool = 'recovery',
): { level: number; spent: number }[] =>
  spellSlots(c.values)
    .filter(
      (s) => s.level <= Math.min(RECOVERY_SLOT_MAX, recoveryBudget(c, pool)) && s.left < s.max,
    )
    .map((s) => ({ level: s.level, spent: s.max - s.left }));

/** Passt die Auswahl (Liste der Grade) zu Vorrat und verbrauchten Plätzen? */
export function canRecover(
  c: Sheet,
  levels: readonly number[],
  pool: RecoveryPool = 'recovery',
): boolean {
  if (!levels.length || levels.reduce((a, b) => a + b, 0) > recoveryBudget(c, pool)) return false;
  const open = new Map(recoverable(c, pool).map((x) => [x.level, x.spent]));
  return levels.every((l) => levels.filter((x) => x === l).length <= (open.get(l) ?? 0));
}

// ---- Göttliche Macht: vertreiben ----

/** Untote zerstören (2014) bzw. versengen (2024). */
const SEAR_LEVEL = 5;

export const TURN_RANGE_M = 9;
export const TURN_ROUNDS = 10;

export type Turning = 'turnUndead' | 'turnUnholy';

const mod = (c: Sheet, key: string): number => abilityModifier(fieldNumber(c.values[key]) ?? 10);

/** Welche Arten das Merkmal vertreibt; leer = der Bogen hat es nicht. */
export function turnedKinds(edition: Edition, c: Sheet, turning: Turning): readonly CreatureKind[] {
  if (turning === 'turnUndead')
    return ruleLevel(c, 'channelCleric') >= CHANNEL_CLERIC ? ['undead'] : [];
  return rulesOf(edition).divinity.paladin === 'turnUnholy' &&
    (isDevoted(c) || hasOwnRule(c.values, 'turnUnholy'))
    ? ['undead', 'fiend']
    : [];
}

/** Untote zerstören: höchster HG, der bei misslungener Rettung vergeht; null = noch nicht. */
export function destroyCr(edition: Edition, c: Sheet): number | null {
  const level = ruleLevel(c, 'destroyUndead');
  if (level < SEAR_LEVEL || rulesOf(edition).divinity.undead !== 'destroy') return null;
  return level >= 17 ? 4 : level >= 14 ? 3 : level >= 11 ? 2 : level >= 8 ? 1 : 0.5;
}

/** Untote versengen (2024): Schaden an jedem, der dem Vertreiben nicht widersteht; null = noch nicht. */
export const searDice = (edition: Edition, c: Sheet): string | null =>
  rulesOf(edition).divinity.undead === 'sear' && ruleLevel(c, 'destroyUndead') >= SEAR_LEVEL
    ? `${Math.max(1, mod(c, 'wis'))}d8`
    : null;

// ---- Göttliche Macht 2024: Göttlicher Funke, Feinde einschüchtern ----

/** Göttlicher Funke: heilen oder Schaden dieser Art. */
export const SPARK_MODES = ['heal', 'radiant', 'necrotic'] as const;
export type SparkMode = (typeof SPARK_MODES)[number];

/** Würfel des Göttlichen Funkens samt Weisheit; null = der Bogen hat ihn nicht. */
export function sparkDice(edition: Edition, c: Sheet): string | null {
  const level = ruleLevel(c, 'channelCleric');
  if (!rulesOf(edition).divinity.spark || level < CHANNEL_CLERIC) return null;
  const dice = level >= 18 ? 4 : level >= 13 ? 3 : level >= 7 ? 2 : 1;
  const wis = mod(c, 'wis');
  return `${dice}d8${wis ? signed(wis) : ''}`;
}

const ABJURE_LEVEL = 9;
export const ABJURE_RANGE_M = 18;

/** Feinde einschüchtern (Paladin ab 9): Höchstzahl der Ziele; 0 = der Bogen hat es nicht. */
export const abjureTargets = (edition: Edition, c: Sheet): number =>
  rulesOf(edition).divinity.paladin === 'abjureFoes' && ruleLevel(c, 'abjureFoes') >= ABJURE_LEVEL
    ? Math.max(1, mod(c, 'cha'))
    : 0;

const SENSE_LEVEL = 3;
export const SENSE_RANGE_M = 18;
/** Göttliches Gespür (2024) spürt diese Arten auf. */
export const SENSED_KINDS = ['celestial', 'fiend', 'undead'] as const;
export type SensedKind = (typeof SENSED_KINDS)[number];

/** Göttliches Gespür als Göttliche Macht (Paladin ab 3). */
export const hasDivineSense = (edition: Edition, c: Sheet): boolean =>
  rulesOf(edition).divinity.sense && ruleLevel(c, 'channelPaladin') >= SENSE_LEVEL;

/** Art der Figur, wenn das Gespür sie meldet, sonst null. */
export const sensedKind = (c: Pick<Character, 'values'> | null | undefined): SensedKind | null =>
  SENSED_KINDS.find((k) => k === kindOfSheet(c)) ?? null;

// ---- Domäne des Lebens: Jünger des Lebens ----

/** Zusätzliche TP je Ziel, wenn dieser Zauber heilt (2 + Grad); 0 = keine. */
export function discipleBonus(
  edition: Edition,
  c: Counted | null,
  label: string | undefined,
  slot: number | undefined,
): number {
  const { level, slotOnly } = rulesOf(edition).disciple;
  const disciple = c && (hasSubclass(c, 'cleric', level) || hasOwnRule(c.values, 'lifeDisciple'));
  const spell = disciple ? spellByLabel(c, label) : null;
  if (!spell || isHealPool(spell.note)) return 0;
  const grade = slot ?? (slotOnly ? 0 : (spell.level ?? 0));
  return grade > 0 ? 2 + grade : 0;
}

export const kindOfSheet = (c: Pick<Character, 'values'> | null | undefined) =>
  creatureKind(String(c?.values['species'] ?? ''));

/** Herausforderungsgrad eines Monsterbogens („HG 1/2“, „CR 5“); null = steht nicht da. */
export function sheetCr(c: Pick<Character, 'values'> | null | undefined): number | null {
  const m = /^(?:HG|CR)\s*(\d+(?:\/\d+)?)/i.exec(String(c?.values['class'] ?? ''));
  return m ? crValue(m[1]!) : null;
}

const RESISTS_TURNING = /(?:vorteil|advantage)[^.\n]*(?:untote vertreiben|turn(?:ing)? undead)/i;

/** Vorteil auf den Rettungswurf gegen das Vertreiben (Ghast, Lich …). */
export const resistsTurning = (c: Pick<Character, 'values'> | null | undefined): boolean =>
  RESISTS_TURNING.test(String(c?.values['features'] ?? ''));

// ---- Göttliche Macht: Leben bewahren ----

const PRESERVE_PER_LEVEL = 5;
export const PRESERVE_RANGE_M = 9;

/** Leben bewahren (Kleriker, Domäne des Lebens ab 2): Punkte zum Verteilen; 0 = hat der Bogen nicht. */
export const preservePoints = (c: Sheet): number =>
  PRESERVE_PER_LEVEL *
  Math.max(
    hasSubclass(c, 'cleric', CHANNEL_CLERIC) ? classLevel(c, 'cleric') : 0,
    ownRuleLevel(c.values, 'preserveLife'),
  );

const id = z.string().min(1).max(64);
const lang = z.enum(['de', 'en']).optional();

export const CASTER_ACTIONS = [
  ...KI_ACTIONS,
  'turnUndead',
  'turnUnholy',
  'slotToPoints',
  'pointsToSlot',
  'recovery',
  'natural',
  'sacredWeapon',
  'preserveLife',
  'divineSpark',
  'abjureFoes',
  'divineSense',
] as const;
export type CasterAction = (typeof CASTER_ACTIONS)[number];

/**
 * Merkmale an einer Nachricht: Betäubender Schlag und Wilder Angreifer am Treffer, Verstärkter
 * Zauber am Schaden, Zielsuchzauber am Fehlschlag.
 */
export const CASTER_BOOSTS = ['stun', 'empower', 'seek', 'savage'] as const;
export type CasterBoost = (typeof CASTER_BOOSTS)[number];

export const casterMessages = [
  /** Merkmal von Bogen `as` einsetzen (Spieler nur eigene). */
  z.object({
    type: z.literal('caster.use'),
    as: id,
    action: z.enum(CASTER_ACTIONS),
    /** Schlaghagel, Göttlicher Funke, Feinde einschüchtern: Ziele; Leben bewahren: weitere Figuren neben den Verbündeten. */
    targetIds: z.array(id).max(HEAL_MAX_TARGETS).optional(),
    /** Geheiligte Waffe: Name im Inventar (fehlt = die geführte). */
    weapon: z.string().trim().min(1).max(80).optional(),
    /** Umwandeln: ein Grad; Arkane oder Natürliche Erholung: alle Grade, die zurückkommen. */
    slots: z.array(z.number().int().min(1).max(SPELL_LEVEL_MAX)).max(10).optional(),
    /** Göttlicher Funke: heilen oder Schaden (fehlt = heilen). */
    spark: z.enum(SPARK_MODES).optional(),
    lang,
    ...handShape,
  }),
  z.object({
    type: z.literal('caster.boost'),
    messageId: id,
    boost: z.enum(CASTER_BOOSTS),
    lang,
    ...handShape,
  }),
] as const;
