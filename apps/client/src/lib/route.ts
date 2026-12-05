/* Abgleiten entlang eines Bewegungspfads (reine Rechenhilfen, testbar). */

export type Point = { x: number; y: number };

/** Gleitgeschwindigkeit in Feldern je Sekunde und Grenzen der Dauer (ms): dezent, nie träge. */
const CELLS_PER_S = 9;
const MIN_MS = 220;
const MAX_MS = 1400;

/** Gesamtlänge (px). */
export function routeLength(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++)
    sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  return sum;
}

/** Dauer des Abgleitens (ms) für eine Pfadlänge. */
export function routeDuration(lengthPx: number, gridSize: number): number {
  const ms = (lengthPx / Math.max(1, gridSize) / CELLS_PER_S) * 1000;
  return Math.min(MAX_MS, Math.max(MIN_MS, ms));
}

/** Weich anfahren und abbremsen. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** Punkt beim Anteil `t` (0…1) der Strecke. */
export function pointAlong(points: readonly Point[], t: number): Point {
  const last = points.at(-1) ?? { x: 0, y: 0 };
  const total = routeLength(points);
  if (total === 0 || t >= 1) return last;
  let rest = Math.max(0, t) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= len && len > 0) {
      const f = rest / len;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    rest -= len;
  }
  return last;
}
