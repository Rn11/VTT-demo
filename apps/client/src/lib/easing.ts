/* Reine Rechenhilfen für Animationen (ohne DOM, testbar). */

/** Ease-out (kubisch) für 0 ≤ t ≤ 1. */
export function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Ease-out mit leichtem Überschwingen („Plopp“). */
export function easeOutBack(t: number): number {
  const c = 1.70158;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

/**
 * Exponentielles Annähern an ein Ziel, unabhängig von der Bildrate.
 * @param tau Zeitkonstante in ms (nach tau ist ~63 % der Strecke geschafft).
 */
export function approach(from: number, to: number, dtMs: number, tau: number): number {
  return to + (from - to) * Math.exp(-dtMs / tau);
}
