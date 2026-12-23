import { hexCell, hexCellCenter, hexRadius } from './hex';
import { normalizeOffset } from './grid';
import type { GridType, Scene } from './types';

/**
 * Einzelne Rasterfelder einer Szene (Quadrat oder Hex): Feld unter einem Punkt, Feldmitte, Linie
 * und Umkreis. Quadrat: `a` = Spalte, `b` = Zeile; Hex: axiale Koordinaten q und r.
 */
export interface Cell {
  a: number;
  b: number;
}

type Point = { x: number; y: number };
export type CellGrid = Pick<Scene, 'gridSize' | 'gridType' | 'gridOffsetX' | 'gridOffsetY'>;

/** Lage des Rasters, zu dem gespeicherte Feldmitten gehören (Nebel, siehe fog.ts). */
export interface CellSpec {
  type: GridType;
  size: number;
  x: number;
  y: number;
}

/** Größter Betrag einer Feldkoordinate (deckt jede Karte ab). */
export const CELL_MAX = 5000;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function cellSpec(grid: CellGrid): CellSpec {
  const o = normalizeOffset(grid.gridType, grid.gridSize, grid.gridOffsetX, grid.gridOffsetY);
  return { type: grid.gridType, size: grid.gridSize, x: o.x, y: o.y };
}

export const sameSpec = (a: CellSpec, b: CellSpec): boolean =>
  a.type === b.type && a.size === b.size && a.x === b.x && a.y === b.y;

export const cellKey = (c: Cell): string => `${c.a},${c.b}`;

export function parseCellKey(key: string): Cell | null {
  const m = /^(-?\d{1,4}),(-?\d{1,4})$/.exec(key);
  if (!m) return null;
  const c = { a: Number(m[1]), b: Number(m[2]) };
  return Math.abs(c.a) <= CELL_MAX && Math.abs(c.b) <= CELL_MAX ? c : null;
}

export function cellAt(p: Point, s: CellSpec): Cell {
  const x = p.x - s.x;
  const y = p.y - s.y;
  if (s.type === 'hex') {
    const { q, r } = hexCell(x, y, s.size);
    return { a: q, b: r };
  }
  return { a: Math.floor(x / s.size), b: Math.floor(y / s.size) };
}

export function cellCenter(c: Cell, s: CellSpec): Point {
  const p =
    s.type === 'hex'
      ? hexCellCenter({ q: c.a, r: c.b }, s.size)
      : { x: (c.a + 0.5) * s.size, y: (c.b + 0.5) * s.size };
  return { x: round2(p.x + s.x), y: round2(p.y + s.y) };
}

/** Ecken eines Feldes um seine Mitte: [x0, y0, x1, y1, …]. */
export function cellCorners(at: Point, s: Pick<CellSpec, 'type' | 'size'>): number[] {
  const { x, y } = at;
  const h = s.size / 2;
  if (s.type !== 'hex') return [x - h, y - h, x + h, y - h, x + h, y + h, x - h, y + h];
  const R = hexRadius(s.size);
  return [
    x,
    y - R,
    x + h,
    y - R / 2,
    x + h,
    y + R / 2,
    x,
    y + R,
    x - h,
    y + R / 2,
    x - h,
    y - R / 2,
  ];
}

/** Liegt der Punkt im Feld mit dieser Mitte? */
export function pointInCell(at: Point, s: Pick<CellSpec, 'type' | 'size'>, x: number, y: number) {
  const dx = Math.abs(x - at.x);
  const dy = Math.abs(y - at.y);
  if (dx > s.size / 2) return false;
  // Schräge Kanten: von der Spitze (R) fällt die Höhe bis zum Rand auf R / 2.
  return s.type === 'hex' ? dy <= hexRadius(s.size) - dx / Math.sqrt(3) : dy <= s.size / 2;
}

/** Schritte zwischen zwei Feldern (Quadrat: Diagonale zählt wie gerade). */
export function cellSteps(from: Cell, to: Cell, type: GridType): number {
  const da = to.a - from.a;
  const db = to.b - from.b;
  if (type === 'hex') return (Math.abs(da) + Math.abs(db) + Math.abs(da + db)) / 2;
  return Math.max(Math.abs(da), Math.abs(db));
}

/** Felder auf der Geraden von `from` (ausgenommen) nach `to`, jedes grenzt ans vorige. */
export function cellLine(from: Cell, to: Cell, s: CellSpec): Cell[] {
  const n = cellSteps(from, to, s.type);
  if (s.type !== 'hex')
    return Array.from({ length: n }, (_, i) => ({
      a: Math.round(from.a + ((to.a - from.a) * (i + 1)) / n),
      b: Math.round(from.b + ((to.b - from.b) * (i + 1)) / n),
    }));
  // Winziger Versatz: Punkte genau auf einer Kante fallen stets auf dieselbe Seite.
  const p = hexCellCenter({ q: from.a, r: from.b }, 1);
  const q = hexCellCenter({ q: to.a, r: to.b }, 1);
  return Array.from({ length: n }, (_, i) => {
    const k = (i + 1) / n;
    const c = hexCell(p.x + (q.x - p.x) * k + 1e-6, p.y + (q.y - p.y) * k + 2e-6, 1);
    return { a: c.q, b: c.r };
  });
}

/** Alle Felder im Umkreis von `radius` Schritten samt der Mitte. */
export function cellsAround(c: Cell, radius: number, type: GridType): Cell[] {
  const out: Cell[] = [];
  for (let da = -radius; da <= radius; da++)
    for (let db = -radius; db <= radius; db++) {
      const n = { a: c.a + da, b: c.b + db };
      if (cellSteps(c, n, type) <= radius) out.push(n);
    }
  return out;
}

/** Paare [a0, b0, a1, b1, …] aus einer Nachricht. */
export function cellsOfPairs(pairs: readonly number[]): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2) out.push({ a: pairs[i]!, b: pairs[i + 1]! });
  return out;
}

export const pairsOfCells = (cells: readonly Cell[]): number[] => cells.flatMap((c) => [c.a, c.b]);
