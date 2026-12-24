import { z } from 'zod';
import { handShape } from './hand-schema';
import type { Rng } from './dice';
import { HOUR } from './gametime';
import { BOUTS, COC_TRAITS, DG_DISORDERS, type BoutKey, type MindTrait } from './madness-data';
import { SANITY_TEMP_LOSS } from './sanity';
import { fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Wahnsinn in Call of Cthulhu nach einem Stabilitätsverlust: Anfall (Runden im Kampf, sonst
 * verlorene Stunden) und Nachwirkung, vorübergehend (Stunden der Spielzeit) oder auf unbestimmte
 * Zeit. Dazu die Liste bleibender Ängste, Zwänge und Störungen (auch Delta Green).
 * Alles steht in den Bogenwerten, ohne eigenes Feld in der Vorlage.
 */

const COC = 'coc7';

/** Zustand: '' | temporary | indefinite | permanent. */
export const MADNESS = 'madness';
/** Restdauer des vorübergehenden Wahnsinns in Sekunden Spielzeit (jsonPatch.ts kennt den Namen). */
export const MADNESS_LEFT = 'madLeft';
/** Laufender Anfall im Kampf: Art und übrige eigene Züge. */
export const BOUT = 'bout';
export const BOUT_ROUNDS = 'boutRounds';
/** Heute verlorene Stabilität und Stand am Morgen. */
export const DAY_LOSS = 'sanDayLoss';
export const DAY_START = 'sanDayStart';
/** Bleibende Ängste, Zwänge, Störungen: Schlüssel mit Komma getrennt. */
export const MIND_TRAITS = 'mindTraits';

export const MADNESS_STATES = ['temporary', 'indefinite', 'permanent'] as const;
export type MadnessState = (typeof MADNESS_STATES)[number];

/** Realitätsprüfung bestanden: sieht klar, bis wieder Stabilität verloren geht. */
export const LUCID = 'lucid';

/** Behandlung je Monat: Psychoanalyse, private Pflege, Anstalt. */
export const CARE_PLACES = ['analysis', 'private', 'asylum'] as const;
export type CarePlace = (typeof CARE_PLACES)[number];
const CARE_CHANCE = { private: 95, asylum: 50 } as const;
const CARE_RELAPSE_FROM = 96;
const CARE_GAIN_DIE = 3;
const CARE_LOSS_DIE = 6;
const SAN_MAX = 99;

const DAY_LOSS_SHARE = 5;
const BOUT_DIE = 10;
const HOURS_DIE = 10;

const id = z.string().min(1).max(64);
export const madnessMessages = [
  /** SL: Wahnsinn von Hand auslösen oder beenden (Call of Cthulhu). */
  z.object({
    type: z.literal('madness.set'),
    characterId: id,
    state: z.enum(['none', 'temporary', 'indefinite']),
  }),
  /** SL: neuer Anfall. */
  z.object({ type: z.literal('madness.bout'), characterId: id }),
  /** Realitätsprüfung während des Wahnsinns (Spieler selbst oder SL). */
  z.object({ type: z.literal('madness.reality'), characterId: id, ...handShape }),
  /** SL: ein Monat Behandlung. */
  z.object({
    type: z.literal('madness.care'),
    characterId: id,
    place: z.enum(CARE_PLACES),
    /** Psychoanalyse: Wert der behandelnden Person. */
    skill: z.number().int().min(1).max(99).optional(),
  }),
] as const;

type Sheet = Pick<Character, 'templateId' | 'values'>;
type Values = Character['values'];

export function madnessOf(c: Sheet): MadnessState | null {
  if (c.templateId !== COC) return null;
  return MADNESS_STATES.find((s) => s === c.values[MADNESS]) ?? null;
}

/** Laufender Anfall mit übrigen Zügen, null = keiner. */
export function boutOf(c: Sheet): { key: BoutKey; rounds: number } | null {
  const rounds = fieldNumber(c.values[BOUT_ROUNDS]) ?? 0;
  const key = c.values[BOUT];
  return c.templateId === COC && rounds > 0 && isBout(key) ? { key, rounds } : null;
}

const isBout = (key: unknown): key is BoutKey =>
  typeof key === 'string' && Object.hasOwn(BOUTS, key);

export const boutText = (key: string, part: 'name' | 'now' | 'later'): readonly [string, string] =>
  isBout(key) ? BOUTS[key][part] : [key, key];

/** Auswahl bleibender Folgen je System; null = System kennt keine. */
export function mindTable(templateId: string): Readonly<Record<string, MindTrait>> | null {
  return templateId === COC ? COC_TRAITS : templateId === 'deltagreen' ? DG_DISORDERS : null;
}

export function mindTraits(c: Sheet): string[] {
  const table = mindTable(c.templateId);
  const raw = c.values[MIND_TRAITS];
  if (!table || typeof raw !== 'string') return [];
  return [...new Set(raw.split(','))].filter((k) => Object.hasOwn(table, k));
}

export const packTraits = (keys: readonly string[]): string => [...new Set(keys)].join(',');

/** Neue Folge auswürfeln, die der Charakter noch nicht hat; null = hat schon alle. */
export function rollTrait(c: Sheet, rng: Rng, only?: 'fear' | 'urge'): string | null {
  const all = Object.keys(mindTable(c.templateId) ?? {});
  const half = Object.keys(COC_TRAITS).length / 2;
  const pool = only === 'fear' ? all.slice(0, half) : only === 'urge' ? all.slice(half) : all;
  const known = mindTraits(c);
  const open = pool.filter((k) => !known.includes(k));
  return open.length ? open[rng(open.length) - 1]! : null;
}

/** Was ein Stabilitätsverlust auslöst. `test` = Intelligenzprobe entscheidet. */
export type Shock = 'none' | 'test' | 'indefinite' | 'permanent' | 'bout';

/** Verlust auf den Tag anrechnen und die Folge bestimmen. */
export function shockOf(
  c: Sheet,
  loss: number,
  sanAfter: number,
): { shock: Shock; values: Values } {
  const before = fieldNumber(c.values[DAY_LOSS]) ?? 0;
  const start = before > 0 ? (fieldNumber(c.values[DAY_START]) ?? 0) : sanAfter + loss;
  const today = before + loss;
  const values = { [DAY_LOSS]: today, [DAY_START]: start };
  const state = madnessOf(c);
  const shock: Shock =
    loss <= 0
      ? 'none'
      : sanAfter <= 0
        ? 'permanent'
        : state !== 'indefinite' && today * DAY_LOSS_SHARE >= start
          ? 'indefinite'
          : state
            ? 'bout'
            : loss >= SANITY_TEMP_LOSS
              ? 'test'
              : 'none';
  return { shock, values: loss > 0 ? values : {} };
}

export const rollMadnessSeconds = (rng: Rng): number => rng(HOURS_DIE) * HOUR;

export interface Bout {
  key: BoutKey;
  /** Runden (im Kampf) bzw. Stunden. */
  n: number;
  /** Neue Angst oder neuer Zwang. */
  trait: string | null;
}

export function rollBout(c: Sheet, rng: Rng): Bout {
  const keys = Object.keys(BOUTS) as BoutKey[];
  const key = keys[rng(keys.length) - 1]!;
  const kind = key === 'fear' || key === 'urge' ? key : null;
  return { key, n: rng(BOUT_DIE), trait: kind && rollTrait(c, rng, kind) };
}

/** Zustand beenden (Zeit abgelaufen, SL). Bleibende Folgen bleiben. */
export const CALM: Values = {
  [MADNESS]: '',
  [MADNESS_LEFT]: 0,
  [BOUT]: '',
  [BOUT_ROUNDS]: 0,
  [LUCID]: false,
};

/** Kann der Charakter gerade prüfen, was wirklich ist? Nicht im Anfall und nicht doppelt. */
export function mayCheckReality(c: Sheet): boolean {
  const state = madnessOf(c);
  return (
    (state === 'temporary' || state === 'indefinite') &&
    !boutOf(c) &&
    c.values[LUCID] !== true &&
    (fieldNumber(c.values['san']) ?? 0) > 0
  );
}

/** Welche Behandlung passt? Pflege nur bei Wahnsinn auf unbestimmte Zeit. */
export function carePlaces(c: Sheet): CarePlace[] {
  const state = madnessOf(c);
  if (c.templateId !== COC || state === 'permanent') return [];
  return state === 'indefinite' ? [...CARE_PLACES] : ['analysis'];
}

export const careChance = (place: CarePlace, skill = 0): number =>
  place === 'analysis' ? skill : CARE_CHANCE[place];

/** Stabilität nach einem Monat; `progress` = angeschlagen. */
export function careResult(
  san: number,
  total: number,
  chance: number,
  rng: Rng,
): { san: number; progress: boolean } {
  if (total >= CARE_RELAPSE_FROM)
    return { san: Math.max(0, san - rng(CARE_LOSS_DIE)), progress: false };
  if (total > chance) return { san, progress: false };
  return { san: Math.max(san, Math.min(SAN_MAX, san + rng(CARE_GAIN_DIE))), progress: true };
}
