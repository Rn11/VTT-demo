import { approach } from './easing';

/** Zeitkonstante (ms), mit der ein Licht auf- bzw. abblendet (~95 % nach 3·tau). */
export const LIGHT_FADE_TAU = 180;
/** Ab dieser Abweichung (Kartenpixel) gilt das Licht als angekommen. */
const SNAP = 0.5;

/**
 * Nächster gezeigter Lichtradius: neue Figuren (prev undefined) und „Weniger Bewegung“ springen
 * sofort, sonst wächst bzw. schrumpft das Licht weich zum Ziel (Fackel entzünden/löschen).
 */
export function stepLight(
  prev: number | undefined,
  target: number,
  dtMs: number,
  reduced: boolean,
): { shown: number; busy: boolean } {
  if (prev === undefined || reduced) return { shown: target, busy: false };
  const next = approach(prev, target, dtMs, LIGHT_FADE_TAU);
  return Math.abs(next - target) < SNAP
    ? { shown: target, busy: false }
    : { shown: next, busy: true };
}
