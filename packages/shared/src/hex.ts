/**
 * Hex-Raster mit Spitze oben. `size` = Breite eines Feldes (Kante zu Kante) in Pixeln,
 * damit Quadrat- und Hex-Raster bei gleicher Rastergröße ähnlich groß wirken.
 */
const SQRT3 = Math.sqrt(3);

export interface Axial {
  q: number;
  r: number;
}

/** Eckenradius eines Feldes. */
export const hexRadius = (size: number): number => size / SQRT3;

function toAxial(x: number, y: number, size: number): Axial {
  const R = hexRadius(size);
  return { q: ((SQRT3 / 3) * x - y / 3) / R, r: ((2 / 3) * y) / R };
}

function roundAxial({ q, r }: Axial): Axial {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

/** Feld, in dem der Punkt liegt. */
export const hexCell = (x: number, y: number, size: number): Axial =>
  roundAxial(toAxial(x, y, size));

/** Mittelpunkt des Feldes, in dem der Punkt liegt. */
export const hexCenter = (x: number, y: number, size: number): { x: number; y: number } =>
  hexCellCenter(hexCell(x, y, size), size);

/** Mittelpunkt eines Feldes. */
export function hexCellCenter({ q, r }: Axial, size: number): { x: number; y: number } {
  const R = hexRadius(size);
  return { x: R * SQRT3 * (q + r / 2), y: R * 1.5 * r };
}

/** Anzahl Felder zwischen den Feldern zweier Punkte. */
export function hexDistance(ax: number, ay: number, bx: number, by: number, size: number): number {
  const a = roundAxial(toAxial(ax, ay, size));
  const b = roundAxial(toAxial(bx, by, size));
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}
