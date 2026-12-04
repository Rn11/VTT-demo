import type { Condition } from './types';
import type { Combat } from './combat';
import { FT_TO_M } from './range';
import { exhaustionLevel, exhaustionSpeed } from './exhaustion';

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

function sheetMeters(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Bewegungsrate aus Bogenwerten (Feld `speed`); null, wenn nicht gesetzt. Fliegt die Figur
 * (Zustand „fliegend“) und hat eine Flugbewegung (`flySpeed`), zählt diese. Erschöpfung wirkt mit,
 * `penalty` (m, z. B. schwere Rüstung ohne genug Stärke) zieht vorher ab.
 */
export function speedFromValues(
  values: Readonly<Record<string, unknown>> | undefined,
  conditions: readonly Condition[] = [],
  penalty = 0,
): number | null {
  const fly = conditions.includes('flying') ? sheetMeters(values?.['flySpeed']) : null;
  const raw = fly !== null && fly > 0 ? fly : sheetMeters(values?.['speed']);
  if (raw === null) return null;
  // Erschöpfung: Stufe 2 halbiert, ab Stufe 5 keine Bewegung.
  return exhaustionSpeed(Math.max(0, round1(raw - penalty)), exhaustionLevel(values));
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

/** Strecke entlang eines Pfads (Summe der Teilstrecken, Meter). */
export function pathMeters(
  points: readonly { x: number; y: number }[],
  gridSize: number,
  metersPerCell: number,
): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++)
    sum += moveMeters(points[i - 1]!, points[i]!, gridSize, metersPerCell);
  return round1(sum);
}

/** Aufeinanderfolgende gleiche Punkte entfernen. */
export function dedupePath<P extends { x: number; y: number }>(points: readonly P[]): P[] {
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y);
}

/** Übrige Bewegung (nie negativ). */
export function movementLeft(limit: number, moved: number): number {
  return Math.max(0, round1(limit - moved));
}

/** Überschreitet die Strecke das Limit? */
export function exceedsSpeed(limit: number, moved: number): boolean {
  return moved > limit + EPS;
}

/** Flugbewegung in Metern aus einem Bewegungstext („Klettern 12 m, Fliegen 24 m“, „fly 80 ft“), sonst 0. */
export function flyMeters(speedNote: string): number {
  const m = /(?:fliegen|flug|fly)\s*(\d+(?:[.,]\d+)?)\s*(m|ft\.?|feet|fu(?:ß|ss))?/i.exec(
    speedNote,
  );
  if (!m) return 0;
  const n = Number(m[1]!.replace(',', '.'));
  const unit = (m[2] ?? 'm').toLowerCase();
  return unit === 'm' ? n : Math.round(n * FT_TO_M * 10) / 10;
}

/** Kennung des laufenden Zugs (Runde + Teilnehmer am Zug), z. B. für Hinweise, die mit dem Zug verfallen. */
export function combatTurnKey(c: Pick<Combat, 'round' | 'currentId'>): string {
  return `${c.round}:${c.currentId ?? ''}`;
}
