/* Geometrie der Flächen-Schablonen (Kegel, Explosion) – ohne Pixi, testbar. */

/** Halber Öffnungswinkel eines Kegels: Breite am Ende = Länge (wie D&D 5e, ~53°). */
export const CONE_HALF_ANGLE = Math.atan(0.5);
/** Bogenpunkte am Kegelende. */
const CONE_ARC_STEPS = 16;

export type TemplateKind = 'cone' | 'burst';

export const isTemplateKind = (kind: string): kind is TemplateKind =>
  kind === 'cone' || kind === 'burst';

/** Länge (Kegel) bzw. Radius (Explosion) aus Start und Ende. */
export function templateSize(p: readonly number[]): number {
  return Math.hypot((p[2] ?? 0) - (p[0] ?? 0), (p[3] ?? 0) - (p[1] ?? 0));
}

/** Umriss eines Kegels als Polygon [x, y, …]: Spitze im Start, Bogen um das Ende. */
export function conePolygon(p: readonly number[]): number[] {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = p;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const dir = Math.atan2(y1 - y0, x1 - x0);
  const out = [x0, y0];
  for (let i = 0; i <= CONE_ARC_STEPS; i++) {
    const a = dir - CONE_HALF_ANGLE + (2 * CONE_HALF_ANGLE * i) / CONE_ARC_STEPS;
    out.push(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
  }
  return out;
}

/**
 * Punkt in der Schablone aus zwei Zufallszahlen 0 ≤ u, v < 1 (gleichmäßig über die Fläche).
 */
export function pointInTemplate(
  kind: TemplateKind,
  p: readonly number[],
  u: number,
  v: number,
): { x: number; y: number } {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = p;
  const size = templateSize(p);
  const r = Math.sqrt(u) * size;
  const a =
    kind === 'burst'
      ? v * Math.PI * 2
      : Math.atan2(y1 - y0, x1 - x0) + (v * 2 - 1) * CONE_HALF_ANGLE;
  return { x: x0 + Math.cos(a) * r, y: y0 + Math.sin(a) * r };
}

/** Liegt der Punkt in der Schablone (Explosion: Kreis, Kegel: Kreisausschnitt)? */
export function pointInsideTemplate(
  kind: TemplateKind,
  p: readonly number[],
  x: number,
  y: number,
): boolean {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = p;
  if (Math.hypot(x - x0, y - y0) > templateSize(p)) return false;
  if (kind === 'burst') return true;
  const diff = Math.atan2(y - y0, x - x0) - Math.atan2(y1 - y0, x1 - x0);
  return Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) <= CONE_HALF_ANGLE;
}

/** Kleiner, deterministischer Zufallsgenerator (gleiche Funken bei allen Teilnehmern). */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
