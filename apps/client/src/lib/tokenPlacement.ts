import { hexCenter } from '@vtt/shared';

interface Point {
  x: number;
  y: number;
}

interface GridInfo {
  gridSize: number;
  gridVisible: boolean;
  gridType: 'square' | 'hex';
}

/** Wie weit (in Feldern) um die Mitte nach einer freien Stelle gesucht wird. */
const SEARCH_RINGS = 6;

function snap(p: Point, grid: GridInfo): Point {
  const g = grid.gridSize;
  if (!grid.gridVisible) return p;
  if (grid.gridType === 'hex') return hexCenter(p.x, p.y, g);
  return { x: (Math.floor(p.x / g) + 0.5) * g, y: (Math.floor(p.y / g) + 0.5) * g };
}

/**
 * Stelle für eine neue Figur: Feld unter der Bildschirmmitte, sonst das nächste Feld,
 * auf dem noch keine Figur steht (Ringe nach außen). Verhindert, dass neue Figuren
 * deckungsgleich übereinander liegen und sich gegenseitig verdecken.
 */
export function freeTokenSpot(center: Point, occupied: readonly Point[], grid: GridInfo): Point {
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
