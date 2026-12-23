import { HOUR } from './gametime';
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

/**
 * Sekunden, die diese Reisenden (Bogen- bzw. Figuren-IDs) seit ihrer letzten Rast schon marschiert
 * sind; der müdeste zählt. `maps` = alle Überlandkarten: Es gilt die jeweils letzte Reise.
 */
export function marchedSince(
  maps: readonly Pick<Travel, 'log'>[],
  ids: readonly string[],
  now: number,
): number {
  const last = (id: string): MarchLog | null =>
    maps
      // Spätere Einträge: Die Uhr wurde seither zurückgestellt.
      .flatMap((m) => (m.log?.[id] && m.log[id].at <= now ? [m.log[id]] : []))
      .reduce<MarchLog | null>((a, b) => (a && a.at >= b.at ? a : b), null);
  return Math.max(
    0,
    ...ids.map((id) => {
      const entry = last(id);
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

/** Reise vermerken; Einträge, die nichts mehr bewirken, fallen weg. */
export function logMarch(
  travel: Travel,
  ids: readonly string[],
  now: number,
  plan: MarchPlan,
): Travel {
  const { log: old = {}, ...rest } = travel;
  const at = now + plan.seconds;
  const kept = Object.entries(old).filter(([, e]) => e.at <= at && at - e.at < REST_AFTER);
  if (travel.march === 'off') return rest;
  const entry = { at, marched: plan.marched };
  return {
    ...rest,
    log: { ...Object.fromEntries(kept), ...Object.fromEntries(ids.map((id) => [id, entry])) },
  };
}
