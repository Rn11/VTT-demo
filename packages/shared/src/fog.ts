import type { Fog, FogShape } from './types';

/** Größte Anzahl gespeicherter Nebelbereiche je Szene. */
export const FOG_MAX_SHAPES = 500;
/** Größte Eckenzahl eines Nebelbereichs. */
export const FOG_MAX_POINTS = 200;
/** Deckt jede Karte vollständig ab. */
export const FOG_ALL = 100_000;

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

/** Ist der Punkt für Spieler sichtbar? Ohne Nebel immer; sonst zählt der zuletzt passende Bereich. */
export function isRevealed(fog: Fog, x: number, y: number): boolean {
  if (!fog.enabled) return true;
  for (let i = fog.shapes.length - 1; i >= 0; i--) {
    const s = fog.shapes[i]!;
    if (pointInPolygon(s.points, x, y)) return s.op === 'reveal';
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
