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
): Measurement {
  const dx = Math.abs(bx - ax) / gridSize;
  const dy = Math.abs(by - ay) / gridSize;
  const cells = Math.round(Math.max(dx, dy));
  return { cells, distance: Math.round(cells * gridDistance * 100) / 100 };
}
