import { nearestOnEdge } from './openings';
import { inRegion, isActive, nearPath, regionCenter, samples, type Region } from './regions';
import { hasArmedTrap, type LootPile } from './loot';
import type { Token } from './types';
import { DOOR_REACH_CELLS, SEARCH_REACH_CELLS, crossesWall, type Wall } from './walls';
import { heightOf } from './height';

/**
 * Verborgene Fallgruben (Öffnung mit `pit`) und die Nähe einer Figur zu Fallen: suchen und
 * entschärfen. Eine Öffnung, die Spieler schon sehen, ist offen: dort gilt nur noch der Sturz.
 */

type Point = { x: number; y: number };

/** Verborgene, noch geschlossene Fallgrube? */
export const isHiddenPit = (r: Region): boolean =>
  r.effect === 'opening' && isActive(r) && !r.visible && r.pit !== undefined;

export interface PitHit {
  region: Region;
  /** Weg bis zum Rand der Grube (abgetastet), endet auf der letzten Stelle davor. */
  walked: Point[];
  /** Erste Stelle über der Grube: Dort stürzt die Figur. */
  inside: Point;
  /** So viele Wegpunkte (ohne Start und Ziel) liegen noch davor. */
  passed: number;
}

/** Erste verborgene Fallgrube auf dem Weg (auch im Vorbeigehen); wer schon darüber steht, zählt nicht. */
export function pitOnPath(
  regions: readonly Region[],
  path: readonly Point[],
  gridSize: number,
): PitHit | null {
  const [start, end] = [path[0], path.at(-1)];
  if (!start || !end || path.length < 2) return null;
  const lids = regions.filter(
    (r) => isHiddenPit(r) && !inRegion(r, start.x, start.y) && nearPath(r, path),
  );
  if (lids.length === 0) return null;
  const legs = path.slice(1).map((p, i) => samples([path[i]!, p], gridSize).map((s) => s.p));
  const points = [...legs.flat(), end];
  const at = points.findIndex((p) => lids.some((r) => inRegion(r, p.x, p.y)));
  const inside = points[at];
  const region = inside && lids.find((r) => inRegion(r, inside.x, inside.y));
  if (!region) return null;
  let left = at;
  const passed = legs.findIndex((leg) => (left -= leg.length) < 0);
  return {
    ...{ region, inside, walked: [start, ...points.slice(0, at)] },
    passed: passed < 0 ? path.length - 2 : passed,
  };
}

type Shape = Pick<Region, 'points'>;
type Standing = Pick<Token, 'x' | 'y' | 'size' | 'elevation'>;

/** Nächste Stelle der Region (steht die Figur darin, ihre eigene). */
const nearestSpot = (r: Shape, p: Point): Point =>
  inRegion(r, p.x, p.y) ? { x: p.x, y: p.y } : nearestOnEdge(r.points, p);

/** So kurz (Kartenpixel) vor der Stelle endet die Sichtlinie: Eine Wand genau am Rand zählt nicht. */
const SPOT_GAP = 2;

/** Liegt eine Stelle der Region höchstens `cells` Felder vom Figurrand und nicht hinter einer Wand? */
function within(
  r: Shape,
  t: Standing,
  gridSize: number,
  walls: readonly Wall[],
  cells: number,
): boolean {
  const reach = (cells + t.size / 2) * gridSize;
  const corners = r.points.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: r.points[i + 1]! }] : []));
  return [nearestSpot(r, t), regionCenter(r), ...corners].some((p) => {
    const [dx, dy] = [p.x - t.x, p.y - t.y];
    const len = Math.hypot(dx, dy);
    if (len > reach) return false;
    if (len <= SPOT_GAP) return true;
    const f = (len - SPOT_GAP) / len;
    return !crossesWall(t.x, t.y, t.x + dx * f, t.y + dy * f, walls, heightOf(t));
  });
}

/** Steht die Figur nah genug, um sich an der Region zu schaffen zu machen? */
export const standsAt = (r: Shape, t: Standing, gridSize: number, walls: readonly Wall[]) =>
  within(r, t, gridSize, walls, DOOR_REACH_CELLS);

/** SG, um diese verborgene Region durch Suchen zu finden; null = hier gibt es nichts zu finden. */
function findDcOf(r: Region): number | null {
  if (r.visible) return null;
  if (isHiddenPit(r)) return r.pit!.findDc ?? null;
  return r.effect === 'trap' && r.trap?.armed ? (r.trap.findDc ?? null) : null;
}

/** Verborgene Fallen und Fallgruben, die eine Suche dieser Figur finden kann, mit ihrem SG. */
export function searchableRegions(
  regions: readonly Region[],
  t: Standing,
  gridSize: number,
  walls: readonly Wall[],
): { id: string; dc: number }[] {
  return regions.flatMap((r) => {
    const dc = findDcOf(r);
    return dc !== null && within(r, t, gridSize, walls, SEARCH_REACH_CELLS)
      ? [{ id: r.id, dc }]
      : [];
  });
}

/** Verschlossene Beute mit unentdeckter Falle, die eine Suche dieser Figur finden kann, mit ihrem SG. */
export function searchableLoot(
  piles: readonly LootPile[],
  t: Standing,
  gridSize: number,
  walls: readonly Wall[],
): { id: string; dc: number }[] {
  return piles.flatMap((p) => {
    const dc = hasArmedTrap(p) && !p.found ? p.trap?.findDc : undefined;
    // Eine Stelle als Fläche ohne Ausdehnung.
    const spot = { points: [p.x, p.y, p.x, p.y, p.x, p.y] };
    return dc !== undefined && within(spot, t, gridSize, walls, SEARCH_REACH_CELLS)
      ? [{ id: p.id, dc }]
      : [];
  });
}
