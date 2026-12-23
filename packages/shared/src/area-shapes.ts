import { pointInPolygon } from './fog';

/**
 * Formen bleibender Zauberflächen: Kreis, Kegel, Linie (Wand), Ringwand und Würfel. Kegel, Linie und
 * Würfel sind konvexe Polygone [x, y, …] in Kartenpixeln; getroffen wird je Feld (Feldmitte darin).
 */

export const AREA_SHAPES = ['circle', 'cone', 'line', 'ring', 'cube'] as const;
export type AreaShape = (typeof AREA_SHAPES)[number];

/** `cloud` = Dampf: zieht um Ecken, Wind löst ihn auf. `wind` = löst Wolken auf, die er berührt. */
export const AREA_AIRS = ['cloud', 'wind'] as const;
export type AreaAir = (typeof AREA_AIRS)[number];

/** Breite einer Linie bzw. Dicke einer Ringwand in Feldern. */
export const AREA_WIDTH_MIN = 0.5;
export const AREA_WIDTH_MAX = 10;
export const AREA_WIDTH_DEFAULT = 1;
/** Höhe von Zauberwänden in Feldern (6 m, wie Feuerwand und Klingenbarriere). */
const LINE_HEIGHT = 4;

/** Formen, die beim Setzen eine Richtung brauchen. */
export const isDirected = (shape: AreaShape | undefined): boolean =>
  shape === 'cone' || shape === 'line';

/** Wände: Linie und Ring. Sie sind gleich hoch und können eine Hitzeseite haben. */
export const isWallShape = (shape: AreaShape | undefined): shape is 'line' | 'ring' =>
  shape === 'line' || shape === 'ring';

/** Lage und Maße einer Fläche; fehlende Form = Kreis. */
export interface AreaGeometry {
  shape?: AreaShape;
  /** Kreis, Ring und Würfel: Mitte; Kegel: Spitze; Linie: Mitte des ersten Feldes. */
  x: number;
  y: number;
  /** Radius (Ring: außen), Länge (Kegel, Linie) bzw. Kantenlänge in Feldern. */
  cells: number;
  /** Richtung bzw. Drehung des Würfels in Grad (0 = rechts, im Uhrzeigersinn). */
  angle?: number;
  /** Breite der Linie bzw. Dicke des Rings in Feldern. */
  width?: number;
  /** Wolke oder Wind: bestimmt, wie Wände die Fläche begrenzen. */
  air?: AreaAir;
}

type Point = { x: number; y: number };

/** Teil einer von Wänden begrenzten Fläche: Umriss samt Umkreis. */
export interface ClipPiece extends Point {
  r: number;
  poly: readonly number[];
}

/** Kreis in Kartenpixeln; mit `poly` nur Umkreis, maßgeblich ist dann der Umriss. */
export interface Circle extends Point {
  r: number;
  poly?: readonly number[];
  /** Ringwand: innerer Radius; das Innere gehört nicht zur Fläche. */
  inner?: number;
  /** Von Wänden begrenzt: nur, was auch in einem dieser Teile liegt (mehrere = zieht um Ecken). */
  clip?: readonly ClipPiece[];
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

/** Umriss der Fläche; null = Kreis oder Ring. */
function outline(a: AreaGeometry, gridSize: number): number[] | null {
  const size = a.cells * gridSize;
  const rad = ((a.angle ?? 0) * Math.PI) / 180;
  const dir = { x: Math.cos(rad), y: Math.sin(rad) };
  switch (a.shape ?? 'circle') {
    case 'circle':
    case 'ring':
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
      return strip(
        { x: a.x - (dir.x * size) / 2, y: a.y - (dir.y * size) / 2 },
        dir,
        size,
        size / 2,
      );
  }
}

/** Seite einer Wand in ihrer Richtung gesehen; Ring (im Uhrzeigersinn): links = außen, rechts = innen. */
export const HEAT_SIDES = ['left', 'right'] as const;
export type HeatSide = (typeof HEAT_SIDES)[number];

/** Hitzeseite einer Wand (Feuerwand): Streifen daneben, in dem sie zum Auslöser ebenfalls trifft. */
export interface AreaHeat {
  side: HeatSide;
  /** Tiefe in Feldern. */
  cells: number;
}

/** Streifen auf der Hitzeseite einer Linie oder Ringwand; null = andere Form. */
export function heatCircle(a: AreaGeometry, heat: AreaHeat, gridSize: number): Circle | null {
  const width = a.width ?? AREA_WIDTH_DEFAULT;
  if (a.shape === 'ring') {
    const outer = a.cells * gridSize;
    const inner = Math.max(0, outer - width * gridSize);
    const depth = heat.cells * gridSize;
    return heat.side === 'left'
      ? { x: a.x, y: a.y, r: outer + depth, inner: outer }
      : { x: a.x, y: a.y, r: inner, inner: Math.max(0, inner - depth) };
  }
  if (a.shape !== 'line') return null;
  const poly = outline(a, gridSize)!;
  // Ecken der Linie: 0/1 links (Anfang, Ende), 3/2 rechts.
  const [near, far, sign] = heat.side === 'left' ? [0, 1, -1] : [3, 2, 1];
  const rad = ((a.angle ?? 0) * Math.PI) / 180;
  const depth = heat.cells * gridSize * sign;
  const out = { x: -Math.sin(rad) * depth, y: Math.cos(rad) * depth };
  const p = { x: poly[2 * near]!, y: poly[2 * near + 1]! };
  const q = { x: poly[2 * far]!, y: poly[2 * far + 1]! };
  const strip4 = [p, q, { x: q.x + out.x, y: q.y + out.y }, { x: p.x + out.x, y: p.y + out.y }];
  // Umlaufsinn wie `outline`: links liegt der Streifen gespiegelt.
  const ordered = heat.side === 'left' ? [...strip4].reverse() : strip4;
  return boundingCircle(ordered.flatMap((v) => [v.x, v.y]));
}

const vertices = (poly: readonly number[]): Point[] =>
  Array.from({ length: poly.length / 2 }, (_, i) => ({ x: poly[2 * i]!, y: poly[2 * i + 1]! }));

/** Fläche als Kreis bzw. Umriss samt Umkreis. */
export function shapeCircle(a: AreaGeometry, gridSize: number): Circle {
  const poly = outline(a, gridSize);
  if (poly) return boundingCircle(poly);
  const round = { x: a.x, y: a.y, r: a.cells * gridSize };
  if (a.shape !== 'ring') return round;
  return { ...round, inner: Math.max(0, a.cells - (a.width ?? AREA_WIDTH_DEFAULT)) * gridSize };
}

/** Punkt in der Mitte einer Zauberwand (Linie oder Ring), der `p` am nächsten liegt. */
export function nearestInWall(a: AreaGeometry, p: Point, gridSize: number): Point {
  if (a.shape === 'ring') {
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    const r = (a.cells - (a.width ?? AREA_WIDTH_DEFAULT) / 2) * gridSize;
    const [ux, uy] = d ? [(p.x - a.x) / d, (p.y - a.y) / d] : [1, 0];
    return { x: a.x + ux * r, y: a.y + uy * r };
  }
  const rad = ((a.angle ?? 0) * Math.PI) / 180;
  const dir = { x: Math.cos(rad), y: Math.sin(rad) };
  const along = (p.x - a.x) * dir.x + (p.y - a.y) * dir.y;
  const k = Math.max(0, Math.min((a.cells - 1) * gridSize, along));
  return { x: a.x + dir.x * k, y: a.y + dir.y * k };
}

function boundingCircle(poly: readonly number[]): Circle {
  const pts = vertices(poly);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { x, y, r: Math.max(...pts.map((p) => Math.hypot(p.x - x, p.y - y))), poly };
}

/** So hoch (in Feldern) reicht eine Fläche über den Boden. */
export function shapeHeight(a: Pick<AreaGeometry, 'shape' | 'cells'>): number {
  if (isWallShape(a.shape)) return LINE_HEIGHT;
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

/** Liegt der Punkt in der Fläche (Kreis, Ring oder Umriss, soweit Wände sie nicht aufhalten)? */
export function inCircle(c: Circle, at: Point): boolean {
  const covers = (p: ClipPiece) =>
    Math.hypot(at.x - p.x, at.y - p.y) <= p.r + EPS && pointInPolygon(p.poly, at.x, at.y);
  if (c.clip && !c.clip.some(covers)) return false;
  if (c.poly) return crossesConvex(c.poly, at, at);
  const d = Math.hypot(at.x - c.x, at.y - c.y);
  return d <= c.r + EPS && d >= (c.inner ?? 0) - EPS;
}

/** Abstand des Punkts zur Strecke a–b. */
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const k = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
}

/** Höchstzahl Prüfpunkte je Strecke. */
const MAX_STEPS = 2000;

/** Punkte der Strecke a–b im Umkreis der Fläche als Anteile 0…1, höchstens `step` Pixel auseinander. */
export function stepsNear(c: Circle, a: Point, b: Point, step: number): number[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (segmentDistance(c, a, b) > c.r) return [];
  if (len < EPS) return [0];
  const mid = ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (len * len);
  const from = Math.max(0, mid - c.r / len);
  const to = Math.min(1, mid + c.r / len);
  const n = Math.min(MAX_STEPS, Math.max(1, Math.ceil(((to - from) * len) / step)));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
}

/** Berührt die Strecke a–b die Fläche? */
export function crossesCircle(c: Circle, a: Point, b: Point, gridSize: number): boolean {
  if (c.clip)
    return stepsNear(c, a, b, gridSize / 8).some((k) =>
      inCircle(c, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }),
    );
  if (c.poly) return crossesConvex(c.poly, a, b);
  // Der Abstand ändert sich stetig: nächster und fernster Punkt entscheiden auch beim Ring.
  const far = Math.max(Math.hypot(a.x - c.x, a.y - c.y), Math.hypot(b.x - c.x, b.y - c.y));
  return segmentDistance(c, a, b) <= c.r + EPS && far >= (c.inner ?? 0) - EPS;
}

/** Ecken, mit denen ein Kreis als Polygon angenähert wird. */
const CIRCLE_POINTS = 48;

const roundPoints = (c: Point, r: number): number[] =>
  Array.from({ length: CIRCLE_POINTS }, (_, i) => {
    const a = (2 * Math.PI * i) / CIRCLE_POINTS;
    return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
  }).flat();

/** Schnitt eines beliebigen Polygons mit einem konvexen (Umlaufsinn wie `outline`). */
function clipConvex(subject: readonly number[], convex: readonly number[]): number[] {
  const edges = vertices(convex);
  return edges
    .reduce<Point[]>((pts, p, i) => {
      const q = edges[(i + 1) % edges.length]!;
      const side = (s: Point) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
      return pts.flatMap((s, k) => {
        const e = pts[(k + 1) % pts.length]!;
        const [ds, de] = [side(s), side(e)];
        const cut =
          ds >= 0 === de >= 0
            ? []
            : [
                {
                  x: s.x + ((e.x - s.x) * ds) / (ds - de),
                  y: s.y + ((e.y - s.y) * ds) / (ds - de),
                },
              ];
        return ds >= 0 ? [s, ...cut] : cut;
      });
    }, vertices(subject))
    .flatMap((p) => [p.x, p.y]);
}

/** Umrisse der Teilflächen; bei Wolken um die Ecke überlappen sie sich. */
export function circlePieces(c: Circle): number[][] {
  return c.clip ? c.clip.map((p) => circleOutline({ ...c, clip: [p] })) : [circleOutline(c)];
}

/** Umriss als ein Polygon [x, y, …], bei mehreren Teilen der erste; der Ring ist an einer Naht aufgeschnitten. */
export function circleOutline(c: Circle): number[] {
  const base = c.poly ?? roundPoints(c, c.r);
  if (c.clip?.[0]) return clipConvex(c.clip[0].poly, base);
  if (!c.inner) return [...base];
  const hole = vertices(roundPoints(c, c.inner));
  const back = [hole[0]!, ...hole.slice(1).reverse(), hole[0]!];
  return [...base, base[0]!, base[1]!, ...back.flatMap((p) => [p.x, p.y])];
}

/** Mitten der Felder, die eine Figur belegt, relativ zu ihrer Mitte. */
export function cellOffsets(size: number, gridSize: number): Point[] {
  const n = Math.max(1, Math.round(size));
  const at = (i: number) => (i - (n - 1) / 2) * gridSize;
  return Array.from({ length: n * n }, (_, i) => ({ x: at(i % n), y: at(Math.floor(i / n)) }));
}

/** Punkte auf dem Umriss und darin, höchstens etwa `step` Pixel auseinander. */
export function samplePoints(c: Circle, step: number): Point[] {
  const n = Math.ceil(c.r / step);
  const row = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * step);
  const inner = row.flatMap((dy) => row.map((dx) => ({ x: c.x + dx, y: c.y + dy })));
  const rim = outlinePoints(c.poly ?? roundPoints(c, c.r), step);
  return [...rim, ...inner].filter((p) => inCircle(c, p));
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
