/** Zwei-Finger-Zoom: reine Rechnung, damit testbar. */

export interface Point {
  x: number;
  y: number;
}

export interface PinchStart {
  /** Abstand der Finger beim Start (Bildschirm-Pixel). */
  dist: number;
  /** Weltmaßstab beim Start. */
  scale: number;
  /** Kartenpunkt unter der Fingermitte beim Start. */
  anchor: Point;
}

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 5;

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
}

/**
 * Neuer Maßstab und Weltposition: der Ankerpunkt bleibt unter der Fingermitte,
 * Maßstab folgt dem Fingerabstand.
 */
export function pinchTransform(
  start: PinchStart,
  mid: Point,
  dist: number,
): { scale: number; x: number; y: number } {
  const ratio = start.dist > 0 ? dist / start.dist : 1;
  const scale = clampScale(start.scale * ratio);
  return { scale, x: mid.x - start.anchor.x * scale, y: mid.y - start.anchor.y * scale };
}
