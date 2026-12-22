/**
 * Formen bleibender Zauberflächen: Kreis, Kegel, Linie (Wand) und Würfel. Alle Umrisse außer dem
 * Kreis sind konvexe Polygone [x, y, …] in Kartenpixeln; getroffen wird je Feld (Feldmitte darin).
 */

export const AREA_SHAPES = ['circle', 'cone', 'line', 'cube'] as const;
export type AreaShape = (typeof AREA_SHAPES)[number];

/** Breite einer Linie in Feldern. */
export const AREA_WIDTH_MIN = 0.5;
export const AREA_WIDTH_MAX = 10;
export const AREA_WIDTH_DEFAULT = 1;
/** Höhe von Zauberwänden in Feldern (6 m, wie Feuerwand und Klingenbarriere). */
const LINE_HEIGHT = 4;

/** Formen, die beim Setzen eine Richtung brauchen. */
export const isDirected = (shape: AreaShape | undefined): boolean =>
  shape === 'cone' || shape === 'line';

/** Lage und Maße einer Fläche; fehlende Form = Kreis. */
export interface AreaGeometry {
  shape?: AreaShape;
  /** Kreis und Würfel: Mitte; Kegel: Spitze; Linie: Mitte des ersten Feldes. */
  x: number;
  y: number;
  /** Radius, Länge (Kegel, Linie) bzw. Kantenlänge in Feldern. */
  cells: number;
  /** Richtung in Grad (0 = rechts, im Uhrzeigersinn). */
  angle?: number;
  /** Breite der Linie in Feldern. */
  width?: number;
}

type Point = { x: number; y: number };

/** Kreis in Kartenpixeln; mit `poly` nur Umkreis, maßgeblich ist dann der Umriss. */
export interface Circle extends Point {
  r: number;
  poly?: readonly number[];
}

/** Halber Öffnungswinkel eines Kegels: Breite am Ende = Länge (wie D&D 5e, ~53°). */
export const CONE_HALF_ANGLE = Math.atan(0.5);
/** Bogenpunkte am Kegelende. */
const CONE_ARC_STEPS = 16;

/** Umriss eines Kegels als Polygon [x, y, …]: Spitze im Start, Bogen um das Ende. */
export function conePolygon(p: readonly number[]): number[] {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = p;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const dir = Math.atan2(y1 - y0, x1 - x0);
  const arc = Array.from({ length: CONE_ARC_STEPS + 1 }, (_, i) => {
    const a = dir - CONE_HALF_ANGLE + (2 * CONE_HALF_ANGLE * i) / CONE_ARC_STEPS;
    return [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
  });
  return [x0, y0, ...arc.flat()];
}

/** Rechteck ab `from` in Richtung `dir`, halbe Breite `half`. */
function strip(from: Point, dir: Point, len: number, half: number): number[] {
  const at = (along: number, side: number) => [
    from.x + dir.x * along - dir.y * side,
    from.y + dir.y * along + dir.x * side,
  ];
  return [at(0, -half), at(len, -half), at(len, half), at(0, half)].flat();
}

/** Umriss der Fläche; null = Kreis. */
function outline(a: AreaGeometry, gridSize: number): number[] | null {
  const size = a.cells * gridSize;
  const rad = ((a.angle ?? 0) * Math.PI) / 180;
  const dir = { x: Math.cos(rad), y: Math.sin(rad) };
  switch (a.shape ?? 'circle') {
    case 'circle':
      return null;
    case 'cone':
      return conePolygon([a.x, a.y, a.x + dir.x * size, a.y + dir.y * size]);
    case 'line': {
      // Halbes Feld zurück: So deckt eine Linie von n Feldern genau n Feldmitten ab.
      const back = gridSize / 2;
      const width = a.width ?? AREA_WIDTH_DEFAULT;
      // Gerade Breite: halbes Feld zur Seite, sonst lägen beide Ränder auf Feldmitten.
      const side = width % 2 === 0 ? back : 0;
      const from = {
        x: a.x - dir.x * back - dir.y * side,
        y: a.y - dir.y * back + dir.x * side,
      };
      return strip(from, dir, size, (width * gridSize) / 2);
    }
    case 'cube':
      return strip({ x: a.x - size / 2, y: a.y }, { x: 1, y: 0 }, size, size / 2);
  }
}

const vertices = (poly: readonly number[]): Point[] =>
  Array.from({ length: poly.length / 2 }, (_, i) => ({ x: poly[2 * i]!, y: poly[2 * i + 1]! }));

/** Fläche als Kreis bzw. Umriss samt Umkreis. */
export function shapeCircle(a: AreaGeometry, gridSize: number): Circle {
  const poly = outline(a, gridSize);
  if (!poly) return { x: a.x, y: a.y, r: a.cells * gridSize };
  const pts = vertices(poly);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { x, y, r: Math.max(...pts.map((p) => Math.hypot(p.x - x, p.y - y))), poly };
}

/** So hoch (in Feldern) reicht eine eckige Fläche über den Boden. */
export function shapeHeight(a: Pick<AreaGeometry, 'shape' | 'cells'>): number {
  if (a.shape === 'line') return LINE_HEIGHT;
  return a.shape === 'cone' ? a.cells / 2 : a.cells;
}

const EPS = 1e-6;

/** Berührt die Strecke a–b das konvexe Polygon (Umlaufsinn wie `outline`)? Rand zählt. */
export function crossesConvex(poly: readonly number[], a: Point, b: Point): boolean {
  const pts = vertices(poly);
  let from = 0;
  let to = 1;
  for (const [i, p] of pts.entries()) {
    const q = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < EPS) continue;
    // Abstand zur Kante, innen positiv.
    const side = (s: Point) => ((q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x)) / len + EPS;
    const da = side(a);
    const db = side(b);
    if (da < 0 && db < 0) return false;
    if (da < 0) from = Math.max(from, da / (da - db));
    else if (db < 0) to = Math.min(to, da / (da - db));
    if (from > to) return false;
  }
  return true;
}

/** Liegt der Punkt in der Fläche (Kreis oder Umriss)? */
export const inCircle = (c: Circle, at: Point): boolean =>
  c.poly ? crossesConvex(c.poly, at, at) : Math.hypot(at.x - c.x, at.y - c.y) <= c.r;

/** Mitten der Felder, die eine Figur belegt, relativ zu ihrer Mitte. */
export function cellOffsets(size: number, gridSize: number): Point[] {
  const n = Math.max(1, Math.round(size));
  const at = (i: number) => (i - (n - 1) / 2) * gridSize;
  return Array.from({ length: n * n }, (_, i) => ({ x: at(i % n), y: at(Math.floor(i / n)) }));
}

/** Punkte auf dem Umriss und darin, höchstens etwa `step` Pixel auseinander. */
export function samplePoints(c: Circle & { poly: readonly number[] }, step: number): Point[] {
  const n = Math.ceil(c.r / step);
  const row = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * step);
  const inner = row.flatMap((dy) => row.map((dx) => ({ x: c.x + dx, y: c.y + dy })));
  return [...outlinePoints(c.poly, step), ...inner.filter((p) => inCircle(c, p))];
}

function outlinePoints(poly: readonly number[], step: number): Point[] {
  const pts = vertices(poly);
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step));
    return Array.from({ length: n }, (_, k) => ({
      x: p.x + ((q.x - p.x) * k) / n,
      y: p.y + ((q.y - p.y) * k) / n,
    }));
  });
}
