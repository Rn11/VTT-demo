import { blurred, inverted, type Gray } from './gray';
import { darkMask, flipSmall, hollow, padded, thinned, withoutThin } from './mask';
import { simplified, trace, withoutSpurs, type Point } from './trace';

export type Segment = [x1: number, y1: number, x2: number, y2: number];

export interface WallScan {
  /** Feldgröße in Bildpixeln: Maßstab für alles, was „klein“ oder „dick“ heißt. */
  cell: number;
  /** 0–100, 50 = natürliche Grenze zwischen Wand und Boden. */
  sensitivity: number;
  /** Wände sind heller als der Boden (Blaupausen). */
  light: boolean;
  /** Auch dünne Striche als Wand nehmen (gezeichnete Pläne); sonst gelten sie als Rasterlinien. */
  thin: boolean;
  /** So viele Wandstücke dürfen es höchstens werden; mehr wird gröber vereinfacht. */
  limit: number;
}

/** Bis zu dieser Dicke (Felder) wird eine Mauer zur Mittellinie statt zu zwei Seiten. */
const WALL_THICKNESS = 0.5;
/** Dünneres (Felder) sind Rasterlinien, Fugen oder Schraffur. */
const THIN_LINE = 0.1;
/** Kleineres (Felder) ist Einrichtung, Schrift oder Schmutz. */
const MIN_PIECE = 0.9;
const MIN_PIECE_THICK = 1.6;
/** So weit (Felder) wird vor dem Suchen dicker Mauern weichgezeichnet. */
const BLUR = 0.08;
/** Hellere Flecken im Fels bis zu dieser Fläche (Felder²) füllen. */
const FILL_AREA = 0.4;
const SPUR = 0.45;
/** Erlaubte Abweichung der vereinfachten Linie (Felder), notfalls gröber. */
const TOLERANCES = [0.09, 0.15, 0.25];
/** Bis zu dieser Länge (Felder) gilt ein Stück zwischen zwei längeren als abgeschrägte Ecke. */
const CHAMFER = 0.3;
/** Fast gerade Stücke (Abweichung in Feldern) genau waagrecht oder senkrecht legen. */
const STRAIGHTEN = 0.12;

/** Wände im Kartenbild vorschlagen (Strecken in Bildpixeln). */
export function findWalls(img: Gray, scan: WallScan): Segment[] {
  const { cell, limit } = scan;
  const rounds = Math.max(1, Math.round((cell * WALL_THICKNESS) / 2));
  const pad = rounds + 2;
  const thinnest = Math.max(2, scan.thin ? 2 : Math.round(cell * THIN_LINE));
  const soft = scan.thin ? img : blurred(img, Math.max(1, Math.round(cell * BLUR)));
  const dark = darkMask(scan.light ? inverted(soft) : soft, scan.sensitivity);
  const solid = flipSmall(withoutThin(dark, thinnest), 0, (area) => area < FILL_AREA * cell * cell);
  const least = (scan.thin ? MIN_PIECE : MIN_PIECE_THICK) * cell;
  const big = flipSmall(solid, 1, (_, w, h) => Math.max(w, h) < least);
  const lines = thinned(hollow(thinned(padded(big, pad), rounds)), rounds);
  const { chains } = trace(withoutSpurs(lines, SPUR * cell));
  let out: Segment[] = [];
  for (const tolerance of TOLERANCES) {
    const paths = chains.map((c) => sharpened(simplified(c.points, tolerance * cell), cell));
    out = straightened(paths, cell).flatMap((path) => segments(path, pad, img));
    if (out.length <= limit) break;
  }
  return out;
}

/**
 * Abgeschrägte Ecken wieder spitz machen: Ein kurzes Stück zwischen zwei längeren wird durch deren
 * Schnittpunkt ersetzt. Endpunkte offener Züge bleiben, dort hängen andere Linien an.
 */
function sharpened(path: Point[], cell: number): Point[] {
  const closed = path[0]!.x === path.at(-1)!.x && path[0]!.y === path.at(-1)!.y;
  const out = closed ? path.slice(0, -1) : [...path];
  const max = CHAMFER * cell;
  const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let i = closed ? 0 : 1; i < (closed ? out.length : out.length - 2); i++) {
    const n = out.length;
    if (n < 4) break;
    const [a, b, c, d] = [out[(i + n - 1) % n]!, out[i]!, out[(i + 1) % n]!, out[(i + 2) % n]!];
    const short = gap(b, c);
    if (short > max || gap(a, b) < short || gap(c, d) < short) continue;
    const corner = crossing(a, b, d, c);
    if (!corner || gap(corner, b) > max || gap(corner, c) > max) continue;
    out[i] = corner;
    out.splice((i + 1) % n, 1);
  }
  return closed ? [...out, out[0]!] : out;
}

/** Schnittpunkt der Geraden a–b und d–c (null = fast parallel). */
function crossing(a: Point, b: Point, d: Point, c: Point): Point | null {
  const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - d.x, c.y - d.y];
  const den = ux * vy - uy * vx;
  if (Math.abs(den) < 0.3 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
  const s = ((d.x - a.x) * vy - (d.y - a.y) * vx) / den;
  return { x: a.x + ux * s, y: a.y + uy * s };
}

/**
 * Ecken leicht schiefer Stücke auf gemeinsame Höhe bzw. Breite ziehen. Gleiche Punkte verschiedener
 * Züge bleiben gleich, damit an Kreuzungen keine Lücke entsteht.
 */
function straightened(paths: Point[][], cell: number): Point[][] {
  const index = new Map<string, number>();
  const spots: Point[] = [];
  const ids = paths.map((path) =>
    path.map((p) => {
      const key = `${p.x}|${p.y}`;
      const known = index.get(key);
      if (known !== undefined) return known;
      index.set(key, spots.length);
      return spots.push(p) - 1;
    }),
  );
  const along = (axis: 'x' | 'y') => {
    const other = axis === 'x' ? 'y' : 'x';
    const parent = spots.map((_, i) => i);
    const root = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    for (const path of ids) {
      for (let k = 1; k < path.length; k++) {
        const [a, b] = [path[k - 1]!, path[k]!];
        const off = Math.abs(spots[a]![axis] - spots[b]![axis]);
        const long = Math.abs(spots[a]![other] - spots[b]![other]);
        if (off <= STRAIGHTEN * cell && long >= off * 4) parent[root(a)] = root(b);
      }
    }
    const groups = new Map<number, number[]>();
    spots.forEach((_, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));
    const value = spots.map((p) => p[axis]);
    for (const list of groups.values()) {
      const at = list.map((i) => spots[i]![axis]);
      const min = Math.min(...at);
      const max = Math.max(...at);
      // Lange, sanft geschwungene Züge nicht platt drücken.
      if (max - min > STRAIGHTEN * 2 * cell) continue;
      for (const i of list) value[i] = (min + max) / 2;
    }
    return value;
  };
  const x = along('x');
  const y = along('y');
  return ids.map((path) =>
    simplified(
      path.map((i) => ({ x: x[i]!, y: y[i]! })),
      0.01,
    ),
  );
}

/** Zug in Strecken zerlegen, Polster abziehen, am Bildrand abschneiden. */
function segments(path: Point[], pad: number, { w, h }: Gray): Segment[] {
  const out: Segment[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const cut = clipped([a.x - pad, a.y - pad, b.x - pad, b.y - pad], w, h);
    if (cut) out.push(cut);
  }
  return out;
}

function clipped([x1, y1, x2, y2]: Segment, w: number, h: number): Segment | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let from = 0;
  let to = 1;
  for (const [step, room] of [
    [-dx, x1],
    [dx, w - x1],
    [-dy, y1],
    [dy, h - y1],
  ] as const) {
    if (step === 0) {
      if (room < 0) return null;
    } else if (step < 0) from = Math.max(from, room / step);
    else to = Math.min(to, room / step);
  }
  if (to - from <= 1e-6) return null;
  // Ungekürzte Enden unverändert lassen: Nachbarstücke teilen sich genau diesen Punkt.
  const start = from === 0 ? [x1, y1] : [x1 + dx * from, y1 + dy * from];
  const end = to === 1 ? [x2, y2] : [x1 + dx * to, y1 + dy * to];
  return [start[0]!, start[1]!, end[0]!, end[1]!];
}
