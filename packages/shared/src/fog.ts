import type { Fog, FogShape } from './types';

/** Größte Anzahl gespeicherter Nebelbereiche je Szene. */
export const FOG_MAX_SHAPES = 500;
/** Größte Eckenzahl eines Nebelbereichs. */
export const FOG_MAX_POINTS = 200;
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

/** Gerade Koordinatenzahl; Polygon ab drei Ecken, Pinsel ab einem Punkt. */
export function validFogShape(s: Pick<FogShape, 'points' | 'brush'>): boolean {
  return s.points.length % 2 === 0 && s.points.length >= (s.brush ? 2 : 6);
}

/** Liegt der Punkt in einem Nebelbereich (Polygon oder Pinselstrich)? */
export function pointInFogShape(s: FogShape, x: number, y: number): boolean {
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
