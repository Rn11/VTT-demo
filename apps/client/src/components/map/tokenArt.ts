/** Geometrie für Zustands-Plaketten am Figurenrand (reine Mathematik, testbar). */

import type { Health } from '@vtt/shared';

const DEG = Math.PI / 180;

/** LP-Bogen über der Figur: von oben links (−152°) bis oben rechts (−28°), Füllung von links. */
export const HP_ARC = { start: -152 * DEG, end: -28 * DEG } as const;

/** Fester Füllstand je bekannter Zustandsstufe (keine genauen LP). */
export const HEALTH_SHARE: Record<Health, number> = { unhurt: 1, hurt: 0.7, bad: 0.25, down: 0 };

/** LP-Farbe nach Anteil: grün, ab der Hälfte bernstein, ab einem Viertel rot. */
export function hpColor(share: number): number {
  if (share > 0.5) return 0x58c063;
  if (share > 0.25) return 0xe2a233;
  return 0xd8443a;
}

/**
 * LP-Farbe im Muster-Modus: Blau, Gelb, Orangerot (Okabe-Ito), auch bei Farbfehlsichtigkeit
 * zu unterscheiden. Dieselben Stufen wie `hpColor`.
 */
export function hpPatternColor(share: number): number {
  if (share > 0.5) return 0x4aa3e0;
  if (share > 0.25) return 0xf0e442;
  return 0xe0601a;
}

/** Abstand der Kerben im gefüllten LP-Bogen: voll glatt, dann gestreift, zuletzt dicht gestreift. */
export function hpNotches(share: number): number[] {
  if (share > 0.5 || share <= 0) return [];
  const step = (share > 0.25 ? 12 : 6) * DEG;
  const filled = (HP_ARC.end - HP_ARC.start) * share;
  return Array.from(
    { length: Math.ceil(filled / step) - 1 },
    (_, i) => HP_ARC.start + (i + 1) * step,
  );
}

/** Startwinkel: rechts knapp unter dem LP-Bogen (−12°), dann im Uhrzeigersinn am Rand entlang. */
const START_ANGLE = -12 * DEG;
/** Höchstens so viele Plaketten; weitere fasst eine „+N“-Plakette zusammen. */
export const MAX_BADGES = 3;

/** Sichtbare Plaketten: bei zu vielen die ersten plus „+N“ an letzter Stelle. */
export function visibleBadges(icons: readonly string[]): string[] {
  if (icons.length <= MAX_BADGES) return [...icons];
  const shown = icons.slice(0, MAX_BADGES - 1);
  return [...shown, `+${icons.length - shown.length}`];
}
/** Abstand zwischen zwei Plaketten relativ zu ihrem Durchmesser. */
const GAP = 1.04;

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
