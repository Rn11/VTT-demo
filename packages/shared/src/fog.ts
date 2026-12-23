import { cellCorners, pointInCell, sameSpec, type CellSpec } from './cells';
import type { Fog, FogShape } from './types';

/** Größte Anzahl gespeicherter Nebelbereiche je Szene. */
export const FOG_MAX_SHAPES = 500;
/** Größte Eckenzahl eines Nebelbereichs. */
export const FOG_MAX_POINTS = 200;
/** Größte Anzahl einzelner Felder in einem Nebelbereich. */
export const FOG_MAX_CELLS = 5000;
/** Deckt jede Karte vollständig ab. */
export const FOG_ALL = 100_000;
/** Grenzen für den Pinselradius (Kartenpixel). */
export const FOG_BRUSH_MIN = 4;
export const FOG_BRUSH_MAX = 2000;

export const EMPTY_FOG: Fog = { enabled: false, shapes: [] };

export function fullRect(op: FogShape['op']): FogShape {
  return {
    op,
    points: [-FOG_ALL, -FOG_ALL, FOG_ALL, -FOG_ALL, FOG_ALL, FOG_ALL, -FOG_ALL, FOG_ALL],
  };
}

/** Punkt-in-Polygon (Strahlverfahren); `points` = [x0, y0, x1, y1, …]. */
export function pointInPolygon(points: readonly number[], x: number, y: number): boolean {
  let inside = false;
  const n = points.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = points[2 * i]!;
    const yi = points[2 * i + 1]!;
    const xj = points[2 * j]!;
    const yj = points[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Quadrierter Abstand von (x, y) zur Strecke a–b. */
function dist2ToSegment(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const k = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
  const ex = x - (ax + k * dx);
  const ey = y - (ay + k * dy);
  return ex * ex + ey * ey;
}

/** Liegt der Punkt im Pinselstrich (Linie mit Radius, runde Enden)? */
export function pointInStroke(points: readonly number[], radius: number, x: number, y: number) {
  const n = Math.floor(points.length / 2);
  const r2 = radius * radius;
  for (let i = 0; i < n; i++) {
    const j = Math.min(i + 1, n - 1);
    const px = points[2 * i]!;
    const py = points[2 * i + 1]!;
    // Schneller Ausschluss über das Rechteck um die Strecke.
    if (Math.min(px, points[2 * j]!) - radius > x || Math.max(px, points[2 * j]!) + radius < x)
      continue;
    if (
      Math.min(py, points[2 * j + 1]!) - radius > y ||
      Math.max(py, points[2 * j + 1]!) + radius < y
    )
      continue;
    const d = dist2ToSegment(px, py, points[2 * j]!, points[2 * j + 1]!, x, y);
    if (d <= r2) return true;
  }
  return false;
}

/** Gerade Koordinatenzahl; Polygon ab drei Ecken, Pinsel und Felder ab einem Punkt. */
export function validFogShape(s: Pick<FogShape, 'points' | 'brush' | 'cell'>): boolean {
  const n = s.points.length;
  const max = (s.cell ? FOG_MAX_CELLS : FOG_MAX_POINTS) * 2;
  return n % 2 === 0 && n >= (s.brush || s.cell ? 2 : 6) && n <= max;
}

type Point = { x: number; y: number };

const centersOf = (s: Pick<FogShape, 'points'>): Point[] =>
  Array.from({ length: s.points.length / 2 }, (_, i) => ({
    x: s.points[2 * i]!,
    y: s.points[2 * i + 1]!,
  }));

/** Umrisse der einzelnen Felder eines Nebelbereichs. */
export const fogCellPolygons = (s: FogShape): number[][] =>
  s.cell ? centersOf(s).map((c) => cellCorners(c, s.cell!)) : [];

/** Umkreis eines Punkts, den die Form dort höchstens abdeckt (Pinselradius, Feldgröße). */
export const fogShapeReach = (s: FogShape): number => s.brush ?? s.cell?.size ?? 0;

/** So viele Feld-Bereiche am Ende der Liste bleiben einzeln (je ein Schritt zurück). */
const CELL_STEPS_KEPT = 25;

/** Feld-Bereiche desselben Rasters zusammenfassen: je Feld gilt nur noch der letzte Stand. */
function mergeCells(run: readonly FogShape[], cell: CellSpec): FogShape[] {
  const state = new Map<string, { p: Point; op: FogShape['op'] }>();
  for (const s of run) for (const p of centersOf(s)) state.set(`${p.x},${p.y}`, { p, op: s.op });
  return (['reveal', 'hide'] as const).flatMap((op) => {
    const points = [...state.values()].flatMap((x) => (x.op === op ? [x.p.x, x.p.y] : []));
    const size = FOG_MAX_CELLS * 2;
    return Array.from({ length: Math.ceil(points.length / size) }, (_, i) => ({
      op,
      points: points.slice(i * size, (i + 1) * size),
      cell,
    }));
  });
}

/**
 * Felder auf- oder zudecken: ein neuer Bereich je Strich oder Reise, damit sich jeder einzeln
 * zurücknehmen lässt. Ältere am Ende der Liste werden zusammengefasst, sonst liefe sie voll.
 */
export function withFogCells(
  shapes: readonly FogShape[],
  op: FogShape['op'],
  cell: CellSpec,
  centers: readonly Point[],
): FogShape[] {
  const fresh = mergeCells([{ op, points: centers.flatMap((p) => [p.x, p.y]), cell }], cell);
  let split = shapes.length;
  while (split > 0 && shapes[split - 1]!.cell && sameSpec(shapes[split - 1]!.cell!, cell)) split--;
  const run = shapes.slice(split);
  if (run.length < 2 * CELL_STEPS_KEPT) return [...shapes, ...fresh];
  return [
    ...shapes.slice(0, split),
    ...mergeCells(run.slice(0, -CELL_STEPS_KEPT), cell),
    ...run.slice(-CELL_STEPS_KEPT),
    ...fresh,
  ];
}

/** Liegt der Punkt in einem Nebelbereich (Polygon oder Pinselstrich)? */
export function pointInFogShape(s: FogShape, x: number, y: number): boolean {
  if (s.cell) {
    for (let i = 0; i + 1 < s.points.length; i += 2)
      if (pointInCell({ x: s.points[i]!, y: s.points[i + 1]! }, s.cell, x, y)) return true;
    return false;
  }
  return s.brush ? pointInStroke(s.points, s.brush, x, y) : pointInPolygon(s.points, x, y);
}

/** Ist der Punkt für Spieler sichtbar? Ohne Nebel immer; sonst zählt der zuletzt passende Bereich. */
export function isRevealed(fog: Fog, x: number, y: number): boolean {
  if (!fog.enabled) return true;
  for (let i = fog.shapes.length - 1; i >= 0; i--) {
    const s = fog.shapes[i]!;
    if (pointInFogShape(s, x, y)) return s.op === 'reveal';
  }
  return false;
}

/** Kurzer Schlüssel für einen Nebelstand (FNV-1a über die Formen), z. B. für Bild-URLs. */
export function fogKey(fog: Fog): string {
  if (!fog.enabled) return 'off';
  let h = 0x811c9dc5;
  const s = JSON.stringify(fog.shapes);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
