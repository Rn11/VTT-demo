import { snapToGrid, type Grid, type Scene } from '@vtt/shared';
import type { Point } from './tokenGroup';

/** Wie weit (in Feldern) um die Mitte nach einer freien Stelle gesucht wird. */
const SEARCH_RINGS = 6;

const snap = (p: Point, grid: Grid): Point => snapToGrid(p, 1, grid);

/**
 * Stelle für eine neue Figur: Feld unter der Bildschirmmitte, sonst das nächste Feld,
 * auf dem noch keine Figur steht (Ringe nach außen). Verhindert, dass neue Figuren
 * deckungsgleich übereinander liegen und sich gegenseitig verdecken. Ohne Karte stehen alle einer
 * Gruppe an derselben Stelle.
 */
export function freeTokenSpot(
  center: Point,
  occupied: readonly Point[],
  grid: Grid & Pick<Scene, 'zones'>,
): Point {
  if (grid.zones) return center;
  const g = grid.gridSize;
  const isFree = (p: Point) => occupied.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= g / 2);
  for (let ring = 0; ring <= SEARCH_RINGS; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const p = snap({ x: center.x + dx * g, y: center.y + dy * g }, grid);
        if (isFree(p)) return p;
      }
    }
  }
  return snap(center, grid);
}
