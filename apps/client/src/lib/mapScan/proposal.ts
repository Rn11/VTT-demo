import {
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  distanceToSegment,
  normalizeOffset,
  type GridPlacement,
  type Scene,
  type Wall,
} from '@vtt/shared';
import type { FoundGrid } from './grid';
import { halved, type Gray } from './gray';
import { findWalls, type Segment, type WallScan } from './walls';

/** So nah (Felder) an einer vorhandenen Wand gilt ein Vorschlag als dieselbe. */
const SAME_WALL = 0.2;
/** Gelöschtes enger, sonst verschwänden Nachbarn mit; bei neuer Empfindlichkeit wandert es leicht. */
const SAME_REMOVED = 0.08;
/** Zusammenhängende Umrisse bis zu dieser Größe (Felder) verschwinden mit einem Klick ganz. */
const SMALL_OUTLINE = 3;
/** So wenig (Pixel über die ganze Karte) darf eine glatte Rastergröße abweichen. */
const ROUND_DRIFT = 1.5;
/** So viel mehr Abweichung gilt noch als Messfehler, wenn das Bild in ganzen Feldern aufgeht. */
const FITTING_BONUS = 3;
/** Raster so nah (Felder) am Kartenrand beginnt genau dort. */
const AT_EDGE = 0.025;
const TRIED = [15, 25, 35, 45, 55, 65];
/** Weniger Wand (Felder) als das ist kein brauchbarer Vorschlag. */
const MIN_TOTAL = 10;
/** Längere Strecken (Felder) machen einen Vorschlag nicht besser. */
const LONG_ENOUGH = 4;
/** Je kleiner, desto eher bleibt es bei der natürlichen Grenze zwischen dunkel und hell (50). */
const EDGE_PENALTY = 300;

const lengthOf = ([x1, y1, x2, y2]: Segment): number => Math.hypot(x2 - x1, y2 - y1);

/**
 * Passende Empfindlichkeit für dieses Bild: Echte Mauern ergeben lange Strecken, Boden und Gras
 * viele kurze. Gerechnet wird am halb so großen Bild, das reicht für den Vergleich.
 */
export function bestSensitivity(img: Gray, scan: Omit<WallScan, 'sensitivity' | 'limit'>): number {
  const small = halved(img);
  const cell = scan.cell / 2;
  let best = { score: 0, sensitivity: 50 };
  for (const sensitivity of TRIED) {
    const found = findWalls(small, { ...scan, cell, sensitivity, limit: Infinity });
    const total = found.reduce((sum, s) => sum + lengthOf(s), 0);
    if (total < MIN_TOTAL * cell) continue;
    const mean = Math.min(LONG_ENOUGH, total / found.length / cell);
    // Bei ähnlich klaren Strecken gewinnt, was mehr Mauern findet.
    const usual = 1 - Math.abs(sensitivity - 50) / EDGE_PENALTY;
    const score = mean * (total / cell) ** 0.25 * usual;
    if (score > best.score) best = { score, sensitivity };
  }
  return best.sensitivity;
}

/** Liegt der Vorschlag auf schon vorhandenen (oder gelöschten) Wänden? */
function covered(s: Segment, walls: readonly Wall[], reach: number): boolean {
  const [x1, y1, x2, y2] = s;
  const near = (x: number, y: number) => walls.some((w) => distanceToSegment(x, y, w) <= reach);
  return near(x1, y1) && near(x2, y2) && near((x1 + x2) / 2, (y1 + y2) / 2);
}

/** Vorschläge, die es noch nicht als Wand oder Tür gibt und die die SL nicht gelöscht hat. */
export function openProposals(
  found: readonly Segment[],
  removed: readonly Segment[],
  scene: Pick<Scene, 'walls' | 'doors' | 'gridSize'>,
): Segment[] {
  const doors = scene.doors.map((d): Wall => [d.x1, d.y1, d.x2, d.y2]);
  const known = [...scene.walls, ...doors];
  return found.filter(
    (s) =>
      !covered(s, known, SAME_WALL * scene.gridSize) &&
      !covered(s, removed, SAME_REMOVED * scene.gridSize),
  );
}

/** Was ein Klick entfernt: das nächste Stück, bei kleinen Umrissen alles, was daran hängt. */
export function pickProposal(
  list: readonly Segment[],
  p: { x: number; y: number },
  reach: number,
  cell: number,
): Segment[] {
  let hit: Segment | null = null;
  let best = reach;
  for (const s of list) {
    const d = distanceToSegment(p.x, p.y, s);
    if (d <= best) {
      best = d;
      hit = s;
    }
  }
  if (!hit) return [];
  const ends = ([x1, y1, x2, y2]: Segment) => [`${x1}|${y1}`, `${x2}|${y2}`];
  const at = new Map<string, Segment[]>();
  for (const s of list) for (const e of ends(s)) at.set(e, [...(at.get(e) ?? []), s]);
  const piece = new Set([hit]);
  for (const s of piece) for (const e of ends(s)) for (const n of at.get(e)!) piece.add(n);
  const all = [...piece];
  const xs = all.flatMap((s) => [s[0], s[2]]);
  const ys = all.flatMap((s) => [s[1], s[3]]);
  const extent = (v: number[]) =>
    v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b));
  return Math.max(extent(xs), extent(ys)) <= SMALL_OUTLINE * cell ? all : [hit];
}

/** Vorschläge, die ganz im aufgezogenen Rahmen liegen. */
export function proposalsIn(
  list: readonly Segment[],
  a: { x: number; y: number },
  b: { x: number; y: number },
): Segment[] {
  const [x0, x1] = a.x < b.x ? [a.x, b.x] : [b.x, a.x];
  const [y0, y1] = a.y < b.y ? [a.y, b.y] : [b.y, a.y];
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  return list.filter((s) => inside(s[0], s[1]) && inside(s[2], s[3]));
}

/** Gefundenes Raster (Kartenpixel) als Einstellung der Szene; kleine Messfehler glätten. */
export function placementOf(
  g: FoundGrid,
  longSide: number,
  shortSide?: number,
): GridPlacement | null {
  const whole = Math.round(g.size);
  // Geht das Bild in ganzen Feldern auf, war es fast sicher so gedacht: mehr Messfehler verzeihen.
  const fits = !!shortSide && longSide % whole === 0 && shortSide % whole === 0;
  const drift = (Math.abs(g.size - whole) * longSide) / g.size;
  const smooth = drift <= ROUND_DRIFT * (fits ? FITTING_BONUS : 1);
  const gridSize = smooth ? whole : Math.round(g.size * 100) / 100;
  if (gridSize < GRID_SIZE_MIN || gridSize > GRID_SIZE_MAX) return null;
  const edge = (v: number) =>
    v <= AT_EDGE * gridSize || v >= (1 - AT_EDGE) * gridSize ? 0 : Math.round(v * 10) / 10;
  const o = normalizeOffset('square', gridSize, g.x, g.y);
  return { gridSize, gridOffsetX: edge(o.x), gridOffsetY: edge(o.y) };
}
