import type { Condition } from './types';

/**
 * Bewegung im Kampf (D&D 5e): Bewegungsrate je Zug in Metern, Spurt verdoppelt,
 * gepackt/festgesetzt/handlungsunfähig = 0, liegend kostet doppelt (= halbe Rate).
 */

/** Mit diesen Zuständen bewegt sich eine Figur nicht aus eigener Kraft. */
export const SPEED_ZERO: readonly Condition[] = [
  'grappled',
  'restrained',
  'paralyzed',
  'stunned',
  'unconscious',
  'dead',
];

/** Toleranz für Rundungen (Meter). */
const EPS = 0.01;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Bewegungsrate aus Bogenwerten (Feld `speed`); null, wenn nicht gesetzt. */
export function speedFromValues(
  values: Readonly<Record<string, unknown>> | undefined,
): number | null {
  const raw = values?.['speed'];
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Erlaubte Bewegung in diesem Zug (Meter). */
export function turnSpeed(base: number, conditions: readonly Condition[], dash: boolean): number {
  if (conditions.some((c) => SPEED_ZERO.includes(c))) return 0;
  const full = dash ? base * 2 : base;
  return round1(conditions.includes('prone') ? full / 2 : full);
}

/** Zurückgelegte Strecke in Metern (Felder, Diagonale zählt wie gerade; Teilfelder anteilig). */
export function moveMeters(
  from: { x: number; y: number },
  to: { x: number; y: number },
  gridSize: number,
  metersPerCell: number,
): number {
  const cells = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / gridSize;
  // Ungerundete Felder: viele kleine Schritte summieren sich (kein Schlupfloch unter einem halben Feld).
  return round1(cells * metersPerCell);
}

/** Übrige Bewegung (nie negativ). */
export function movementLeft(limit: number, moved: number): number {
  return Math.max(0, round1(limit - moved));
}

/** Überschreitet die Strecke das Limit? */
export function exceedsSpeed(limit: number, moved: number): boolean {
  return moved > limit + EPS;
}
