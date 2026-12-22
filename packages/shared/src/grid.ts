import { hexCenter, hexRadius } from './hex';
import type { GridType, Scene } from './types';

type Point = { x: number; y: number };

/** Grenzen der Rastergröße (Pixel je Feld). */
export const GRID_SIZE_MIN = 10;
export const GRID_SIZE_MAX = 500;
/** Größter gespeicherter Versatz; gespeichert wird stets weniger als eine Wiederholung des Rasters. */
export const GRID_OFFSET_MAX = 1000;

export type Grid = Pick<
  Scene,
  'gridSize' | 'gridVisible' | 'gridType' | 'gridOffsetX' | 'gridOffsetY'
>;
export type GridPlacement = Pick<Scene, 'gridSize' | 'gridOffsetX' | 'gridOffsetY'>;

/** Auf Hundertstel Pixel: genau genug, damit sich auch auf großen Karten nichts aufschaukelt. */
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Abstand, nach dem sich das Raster wiederholt (Hex: zwei Zeilen). */
function gridPeriod(type: GridType, size: number): Point {
  return { x: size, y: type === 'hex' ? hexRadius(size) * 3 : size };
}

const wrap = (v: number, period: number) => {
  const r = round2(v - Math.floor(v / period) * period);
  return r >= round2(period) ? 0 : r;
};

/** Gleichwertiger Versatz innerhalb einer Wiederholung des Rasters (nie negativ). */
export function normalizeOffset(type: GridType, size: number, x: number, y: number): Point {
  const period = gridPeriod(type, size);
  return { x: wrap(x, period.x), y: wrap(y, period.y) };
}

/** Feld-Einrasten samt Versatz (Größe der Figur beachtet); ohne sichtbares Raster nur gerundet. */
export function snapToGrid(p: Point, size: number, grid: Grid): Point {
  if (!grid.gridVisible) return { x: Math.round(p.x), y: Math.round(p.y) };
  const g = grid.gridSize;
  const { gridOffsetX: ox, gridOffsetY: oy } = grid;
  if (grid.gridType === 'hex') {
    const c = hexCenter(p.x - ox, p.y - oy, g);
    return { x: Math.round(c.x + ox), y: Math.round(c.y + oy) };
  }
  const odd = Math.round(size) % 2 === 1 || size < 1;
  const snap = (v: number) => (odd ? (Math.floor(v / g) + 0.5) * g : Math.round(v / g) * g);
  return { x: Math.round(snap(p.x - ox) + ox), y: Math.round(snap(p.y - oy) + oy) };
}

/** Aufgezogener Rahmen: Quadrat um `cells` × `cells` Felder, bei Hex `cells` Felder einer Zeile. */
export interface AlignFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rastergröße, die sich aus dem Rahmen ergibt. */
  size: number;
}

/** Rahmen vom Ankerpunkt zum Zeiger; die längere Seite bestimmt die Größe (Hex: die Breite). */
export function alignFrame(from: Point, to: Point, cells: number, type: GridType): AlignFrame {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const long = type === 'hex' ? Math.abs(dx) : Math.max(Math.abs(dx), Math.abs(dy));
  const size = round2(long / cells);
  const w = size * cells;
  const h = type === 'hex' ? hexRadius(size) * 2 : w;
  return { x: dx < 0 ? from.x - w : from.x, y: dy < 0 ? from.y - h : from.y, w, h, size };
}

/** Rastergröße und Versatz zum Rahmen; null = Felder zu klein oder zu groß. */
export function gridFromFrame(f: AlignFrame, type: GridType): GridPlacement | null {
  if (f.size < GRID_SIZE_MIN || f.size > GRID_SIZE_MAX) return null;
  // Quadrate: Versatz = Ecke eines Feldes; Hex: Mitte eines Feldes.
  const at = type === 'hex' ? { x: f.x + f.size / 2, y: f.y + f.h / 2 } : f;
  const o = normalizeOffset(type, f.size, at.x, at.y);
  return { gridSize: f.size, gridOffsetX: o.x, gridOffsetY: o.y };
}

/**
 * Überträgt Kartenpunkte auf eine andere Karte, gleiches Feld über gleichem Feld (Stockwerke):
 * Ziel = Punkt · scale + (x, y). Der Versatz ist nur bis auf ganze Felder bekannt, deshalb gilt
 * die kleinste Verschiebung.
 */
export function gridTransfer(
  from: GridPlacement,
  to: GridPlacement & Pick<Scene, 'gridType'>,
): { scale: number; x: number; y: number } {
  const scale = to.gridSize / from.gridSize;
  const period = gridPeriod(to.gridType, to.gridSize);
  const nearest = (d: number, p: number) => round2(d - Math.round(d / p) * p);
  return {
    scale,
    x: nearest(to.gridOffsetX - from.gridOffsetX * scale, period.x),
    y: nearest(to.gridOffsetY - from.gridOffsetY * scale, period.y),
  };
}
