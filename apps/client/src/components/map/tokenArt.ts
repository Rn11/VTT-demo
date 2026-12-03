/** Geometrie für Zustands-Plaketten am Figurenrand (reine Mathematik, testbar). */

const DEG = Math.PI / 180;

/** LP-Bogen über der Figur: von oben links (−152°) bis oben rechts (−28°), Füllung von links. */
export const HP_ARC = { start: -152 * DEG, end: -28 * DEG } as const;

/** LP-Farbe nach Anteil: grün, ab der Hälfte bernstein, ab einem Viertel rot. */
export function hpColor(share: number): number {
  if (share > 0.5) return 0x58c063;
  if (share > 0.25) return 0xe2a233;
  return 0xd8443a;
}

/** Startwinkel: rechts knapp unter dem LP-Bogen (−8°), dann im Uhrzeigersinn am Rand entlang. */
const START_ANGLE = -8 * DEG;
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
