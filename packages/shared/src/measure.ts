import { hexDistance } from './hex';

export interface Measurement {
  /** Rasterfelder (Diagonale zählt wie ein gerades Feld, wie bei D&D 5e). */
  cells: number;
  /** Strecke in der Einheit der Szene. */
  distance: number;
}

/** Misst die Strecke zwischen zwei Kartenpunkten in Feldern und Szeneneinheiten. */
export function measure(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  gridSize: number,
  gridDistance: number,
  gridType: 'square' | 'hex' = 'square',
  /** Rasterversatz: bei Hex entscheidet er, in welchem Feld ein Punkt liegt. */
  offset: { x: number; y: number } = { x: 0, y: 0 },
): Measurement {
  if (gridType === 'hex') {
    const cells = hexDistance(ax - offset.x, ay - offset.y, bx - offset.x, by - offset.y, gridSize);
    return { cells, distance: Math.round(cells * gridDistance * 100) / 100 };
  }
  const dx = Math.abs(bx - ax) / gridSize;
  const dy = Math.abs(by - ay) / gridSize;
  const cells = Math.round(Math.max(dx, dy));
  return { cells, distance: Math.round(cells * gridDistance * 100) / 100 };
}
