import { HOUR, timeParts } from './gametime';
import {
  TRAVEL_MAX_SECONDS,
  travelSeconds,
  travelTooFar,
  type MarchLog,
  type Travel,
  type TravelLeg,
} from './travel';

/**
 * Tagesmarsch (D&D 5e, SRD 5.1): 8 Stunden am Tag sind frei. Danach lagert die Gruppe bis zum
 * nächsten Morgen, oder jede weitere volle Stunde verlangt einen Rettungswurf auf Konstitution
 * gegen SG 10 + Stunden über 8; Misserfolg = eine Stufe Erschöpfung.
 */
export const MARCH_SECONDS = 8 * HOUR;
/** Nachtlager: bis zum Aufbruch am nächsten Tag. */
export const CAMP_SECONDS = 16 * HOUR;
/** Ab dieser Pause beginnt der Tagesmarsch von vorn (lange Rast). */
const REST_AFTER = 8 * HOUR;
/** Längster Gewaltmarsch ohne Rast. */
export const FORCED_MAX_SECONDS = 24 * HOUR;
const FORCED_BASE_DC = 10;

/** Eintrag der Figur; null = keiner oder die Uhr wurde seither zurückgestellt. */
function logOf(travel: Travel, tokenId: string, now: number): MarchLog | null {
  const entry = travel.log?.[tokenId];
  return entry && entry.at <= now ? entry : null;
}

/** Sekunden, die diese Figuren seit ihrer letzten Rast schon marschiert sind (die müdeste zählt). */
export function marchedSince(travel: Travel, tokenIds: readonly string[], now: number): number {
  return Math.max(
    0,
    ...tokenIds.map((id) => {
      const entry = logOf(travel, id, now);
      return entry && now - entry.at < REST_AFTER ? entry.marched : 0;
    }),
  );
}

export interface MarchPlan {
  /** Reine Wegzeit in Sekunden. */
  walking: number;
  /** Nachtlager unterwegs. */
  camps: number;
  /** Wegzeit samt Nachtlagern. */
  seconds: number;
  /** SG je voller Stunde über 8 (nur Gewaltmarsch). */
  dcs: number[];
  /** Marsch seit der letzten Rast bei der Ankunft. */
  marched: number;
}

/** Weg in Tagesmärsche teilen; `before` = heute schon marschiert. */
export function planMarch(travel: Travel, legs: readonly TravelLeg[], before: number): MarchPlan {
  const walking = travelSeconds(legs);
  const plain = { walking, camps: 0, seconds: walking, dcs: [], marched: 0 };
  if (travel.march === 'off' || walking === 0) return plain;
  const total = before + walking;
  if (travel.march === 'forced') {
    const over = (s: number) => Math.max(0, Math.floor((s - MARCH_SECONDS) / HOUR));
    const first = over(before);
    const dcs = Array.from(
      { length: over(total) - first },
      (_, i) => FORCED_BASE_DC + first + i + 1,
    );
    return { ...plain, dcs, marched: total };
  }
  const today = Math.max(0, MARCH_SECONDS - before);
  if (walking <= today) return { ...plain, marched: total };
  const camps = Math.ceil((walking - today) / MARCH_SECONDS);
  return {
    ...plain,
    camps,
    seconds: walking + camps * CAMP_SECONDS,
    marched: walking - today - (camps - 1) * MARCH_SECONDS,
  };
}

/** Warum die Reise so nicht losgehen kann; null = alles gut. */
export function marchProblem(
  travel: Travel,
  legs: readonly TravelLeg[],
  plan: MarchPlan,
): 'travelTooFar' | 'travelForcedTooLong' | null {
  if (travelTooFar(legs) || plan.seconds > TRAVEL_MAX_SECONDS) return 'travelTooFar';
  if (travel.march === 'forced' && plan.marched > FORCED_MAX_SECONDS) return 'travelForcedTooLong';
  return null;
}

/** Tage der Reise, für die diese Figur noch nichts gegessen hat (auch angebrochene). */
export function mealDays(travel: Travel, tokenId: string, now: number, seconds: number): number {
  if (!travel.supplies || seconds <= 0) return 0;
  const fed = logOf(travel, tokenId, now)?.fed ?? 0;
  const first = Math.max(timeParts(now).day, fed + 1);
  return Math.max(0, timeParts(now + seconds - 1).day - first + 1);
}

/** Reise vermerken; Einträge, die nichts mehr bewirken, fallen weg. */
export function logMarch(
  travel: Travel,
  tokenIds: readonly string[],
  now: number,
  plan: MarchPlan,
): Travel {
  const { log: old = {}, ...rest } = travel;
  const at = now + plan.seconds;
  const today = timeParts(at).day;
  const kept = Object.entries(old).filter(
    ([, e]) => e.at <= at && (at - e.at < REST_AFTER || e.fed >= today),
  );
  if (travel.march === 'off' && !travel.supplies) return rest;
  const fed = travel.supplies ? timeParts(at - 1).day : 0;
  const entry = { at, marched: plan.marched, fed };
  return {
    ...rest,
    log: { ...Object.fromEntries(kept), ...Object.fromEntries(tokenIds.map((id) => [id, entry])) },
  };
}
