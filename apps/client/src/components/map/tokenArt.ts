/** Geometrie für Zustands-Plaketten am Figurenrand (reine Mathematik, testbar). */

/** Startwinkel: oben rechts (−40°, unter der LP-Leiste), dann im Uhrzeigersinn am Rand entlang. */
const START_ANGLE = (-40 * Math.PI) / 180;
/** Abstand zwischen zwei Plaketten relativ zu ihrem Durchmesser. */
const GAP = 1.12;

export interface BadgeSpot {
  x: number;
  y: number;
}

/**
 * Mittelpunkte für `n` runde Plaketten (Durchmesser `size`) auf einem Kreis mit Radius `r`
 * um die Figur. Bei vielen Plaketten wird der Bogen über die Unterseite fortgesetzt.
 */
export function badgeSpots(n: number, r: number, size: number): BadgeSpot[] {
  if (n <= 0 || !(r > 0) || !(size > 0)) return [];
  const step = Math.min(Math.PI / 3, (size * GAP) / r);
  return Array.from({ length: n }, (_, i) => {
    const a = START_ANGLE + i * step;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
}
