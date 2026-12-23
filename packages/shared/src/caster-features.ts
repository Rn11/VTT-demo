import { z } from 'zod';
import { classLevel } from './class-features';
import { crValue } from './compendium';
import { KI_ACTIONS, KI_LEVEL, monkLevel } from './monk';
import { creatureKind, type CreatureKind } from './creature-kind';
import { parseClasses, subclassOf } from './levelup';
import type { Character, SheetItem } from './types';
import { SPELL_LEVEL_MAX, spellSlots } from './uses';

/**
 * Klassenmerkmale der Zauberwirkenden (D&D 5e, SRD 5.1): Zauberpunkte, Göttliche Macht, Ki,
 * Arkane Erholung. Nutzungen zählt ein Eintrag im Bogen; fehlt er, legt ihn der erste Einsatz an.
 * Ausführung: server/casterFeatures.ts; Metamagie: metamagic.ts; Mönch: monk.ts.
 */

export const CASTER_POOLS = ['sorcery', 'ki', 'channel', 'recovery'] as const;
export type CasterPool = (typeof CASTER_POOLS)[number];

type Sheet = Pick<Character, 'templateId' | 'values'>;
type Counted = Sheet & Pick<Character, 'items'>;

export const SORCERY_LEVEL = 2;
const CHANNEL_CLERIC = 2;
const CHANNEL_PALADIN = 3;

/** Göttliche Macht: Kleriker 1/2/3-mal ab Stufe 2/6/18, Paladin einmal ab 3 (zählt nicht zusammen). */
function channelUses(c: Sheet): number {
  const cleric = classLevel(c, 'cleric');
  const uses = cleric >= 18 ? 3 : cleric >= 6 ? 2 : cleric >= CHANNEL_CLERIC ? 1 : 0;
  return Math.max(uses, classLevel(c, 'paladin') >= CHANNEL_PALADIN ? 1 : 0);
}

const from = (level: number, min: number): number => (level >= min ? level : 0);

const POOLS: Readonly<
  Record<CasterPool, { match: RegExp; name: readonly [string, string]; max: (c: Sheet) => number }>
> = {
  sorcery: {
    match: /^(zauberpunkte|sorcery points|quelle der magie|font of magic)\b/i,
    name: ['Zauberpunkte', 'Sorcery Points'],
    max: (c) => from(classLevel(c, 'sorcerer'), SORCERY_LEVEL),
  },
  ki: {
    // Nicht „Ki-verstärkte Schläge“.
    match: /^ki(?:-punkte| points)?\s*(?:$|\()/i,
    name: ['Ki', 'Ki'],
    max: (c) => from(monkLevel(c), KI_LEVEL),
  },
  channel: {
    match: /^(göttliche macht|channel divinity)(?!:)/i,
    name: ['Göttliche Macht fokussieren', 'Channel Divinity'],
    max: channelUses,
  },
  recovery: {
    match: /^(arkane erholung|arcane recovery)\b/i,
    name: ['Arkane Erholung', 'Arcane Recovery'],
    max: (c) => (classLevel(c, 'wizard') > 0 ? 1 : 0),
  },
};

export const poolMax = (c: Sheet, pool: CasterPool): number => POOLS[pool].max(c);

const isPool = (it: SheetItem, pool: CasterPool): boolean =>
  it.kind === 'ability' && it.level === undefined && POOLS[pool].match.test(it.name);

const poolIndex = (items: readonly SheetItem[], pool: CasterPool): number => {
  const counted = items.findIndex((it) => isPool(it, pool) && it.usesMax !== null);
  return counted >= 0 ? counted : items.findIndex((it) => isPool(it, pool));
};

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

/** Zähler nach einem Stufenaufstieg: neue Merkmale anlegen, Höchstzahlen anheben. */
export function levelCasterItems(
  items: readonly SheetItem[],
  before: Sheet,
  after: Sheet,
  lang: 'de' | 'en',
): SheetItem[] {
  return CASTER_POOLS.reduce<SheetItem[]>(
    (list, pool) => {
      const [was, now] = [poolMax(before, pool), poolMax(after, pool)];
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

/** Zauberpunkte für einen neuen Platz, Grad 1–5. */
export const SLOT_COST: readonly number[] = [2, 3, 5, 6, 7];
export const CREATED_SLOT_MAX = SLOT_COST.length;

// ---- Arkane Erholung ----

const RECOVERY_SLOT_MAX = 5;

/** Summe der Grade, die die Arkane Erholung zurückbringt: halbe Magierstufe, aufgerundet. */
export const recoveryBudget = (c: Sheet): number => Math.ceil(classLevel(c, 'wizard') / 2);

/** Grade, die sich zurückholen lassen, mit der Zahl verbrauchter Plätze. */
export const recoverable = (c: Sheet): { level: number; spent: number }[] =>
  spellSlots(c.values)
    .filter((s) => s.level <= Math.min(RECOVERY_SLOT_MAX, recoveryBudget(c)) && s.left < s.max)
    .map((s) => ({ level: s.level, spent: s.max - s.left }));

/** Passt die Auswahl (Liste der Grade) zu Vorrat und verbrauchten Plätzen? */
export function canRecover(c: Sheet, levels: readonly number[]): boolean {
  if (!levels.length || levels.reduce((a, b) => a + b, 0) > recoveryBudget(c)) return false;
  const open = new Map(recoverable(c).map((x) => [x.level, x.spent]));
  return levels.every((l) => levels.filter((x) => x === l).length <= (open.get(l) ?? 0));
}

// ---- Göttliche Macht: vertreiben ----

export const TURN_RANGE_M = 9;
export const TURN_ROUNDS = 10;

export type Turning = 'turnUndead' | 'turnUnholy';

/** Welche Arten das Merkmal vertreibt; leer = der Bogen hat es nicht. */
export function turnedKinds(c: Sheet, turning: Turning): readonly CreatureKind[] {
  if (turning === 'turnUndead') return classLevel(c, 'cleric') >= CHANNEL_CLERIC ? ['undead'] : [];
  const devoted =
    c.templateId === 'dnd5e' &&
    parseClasses(String(c.values['class'] ?? '')).some(
      (p) => p.key === 'paladin' && p.level >= CHANNEL_PALADIN && subclassOf(p).kind === 'srd',
    );
  return devoted ? ['undead', 'fiend'] : [];
}

/** Untote zerstören: höchster HG, der bei misslungener Rettung vergeht; null = noch nicht. */
export function destroyCr(c: Sheet): number | null {
  const level = classLevel(c, 'cleric');
  if (level < 5) return null;
  return level >= 17 ? 4 : level >= 14 ? 3 : level >= 11 ? 2 : level >= 8 ? 1 : 0.5;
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

const id = z.string().min(1).max(64);
const lang = z.enum(['de', 'en']).optional();

export const CASTER_ACTIONS = [
  ...KI_ACTIONS,
  'turnUndead',
  'turnUnholy',
  'slotToPoints',
  'pointsToSlot',
  'recovery',
] as const;
export type CasterAction = (typeof CASTER_ACTIONS)[number];

/** Merkmale an einer Nachricht: Betäubender Schlag am Treffer, Verstärkter Zauber am Schaden. */
export const CASTER_BOOSTS = ['stun', 'empower'] as const;
export type CasterBoost = (typeof CASTER_BOOSTS)[number];

export const casterMessages = [
  /** Merkmal von Bogen `as` einsetzen (Spieler nur eigene). */
  z.object({
    type: z.literal('caster.use'),
    as: id,
    action: z.enum(CASTER_ACTIONS),
    /** Schlaghagel: ein oder zwei Ziele. */
    targetIds: z.array(id).max(2).optional(),
    /** Umwandeln: ein Grad; Arkane Erholung: alle Grade, die zurückkommen. */
    slots: z.array(z.number().int().min(1).max(SPELL_LEVEL_MAX)).max(10).optional(),
    lang,
  }),
  z.object({ type: z.literal('caster.boost'), messageId: id, boost: z.enum(CASTER_BOOSTS), lang }),
] as const;
