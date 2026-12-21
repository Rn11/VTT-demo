/**
 * Todesrettungswürfe (D&D 5e): Bei 0 TP würfelt die Figur W20 – ab 10 Erfolg, darunter
 * Misserfolg; natürliche 1 zählt doppelt, natürliche 20 bringt 1 TP zurück. Drei Erfolge =
 * stabil, drei Misserfolge = tot.
 * Schaden bei 0 TP = ein Misserfolg. „Stabil“ bleibt als drei Erfolge sichtbar, bis Heilung alles zurücksetzt.
 */

/** Bogenfelder der Zähler. */
export const DEATH_SUCCESS_KEY = 'deathSuccess';
export const DEATH_FAIL_KEY = 'deathFail';
/** Drei Erfolge bzw. Misserfolge entscheiden. */
export const DEATH_SAVES_NEEDED = 3;
/** Ab diesem Wurf gelingt der Todesrettungswurf. */
export const DEATH_SAVE_DC = 10;

export interface DeathSaves {
  success: number;
  fail: number;
}

/** Was nach dem Wurf gilt: weiter würfeln, stabil, tot oder mit 1 TP wieder wach. */
export type DeathState = 'dying' | 'stable' | 'dead' | 'revived';

/** Ausgang eines einzelnen Todesrettungswurfs. */
export type DeathRoll = 'success' | 'fail' | 'critFail' | 'critSuccess';

export interface DeathStep {
  saves: DeathSaves;
  roll: DeathRoll;
  state: DeathState;
}

const clamp = (n: number) => Math.max(0, Math.min(DEATH_SAVES_NEEDED, Math.trunc(n)));

/** Zähler aus Bogenwerten (fehlend/ungültig = 0). */
export function deathSavesFromValues(values: Record<string, unknown>): DeathSaves {
  const num = (v: unknown) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? parseInt(v, 10) : NaN;
    return Number.isFinite(n) ? clamp(n) : 0;
  };
  return { success: num(values[DEATH_SUCCESS_KEY]), fail: num(values[DEATH_FAIL_KEY]) };
}

/** Stand der Zähler: tot, stabil oder noch am Sterben. */
export function deathState(s: DeathSaves): Exclude<DeathState, 'revived'> {
  if (s.fail >= DEATH_SAVES_NEEDED) return 'dead';
  if (s.success >= DEATH_SAVES_NEEDED) return 'stable';
  return 'dying';
}

/** Einen gewürfelten W20 (natürlicher Wert) auf die Zähler anwenden. */
export function deathSaveStep(s: DeathSaves, d20: number, bonus = 0): DeathStep {
  if (d20 >= 20) return { saves: { success: 0, fail: 0 }, roll: 'critSuccess', state: 'revived' };
  const roll: DeathRoll = d20 <= 1 ? 'critFail' : d20 + bonus >= DEATH_SAVE_DC ? 'success' : 'fail';
  const saves =
    roll === 'success'
      ? { ...s, success: clamp(s.success + 1) }
      : { ...s, fail: clamp(s.fail + (roll === 'critFail' ? 2 : 1)) };
  return { saves, roll, state: deathState(saves) };
}

/** Schaden bei 0 TP: ein Misserfolg; eine stabile Figur ringt wieder mit dem Tod (Erfolge weg). */
export function deathDamage(s: DeathSaves): DeathSaves {
  const success = deathState(s) === 'stable' ? 0 : s.success;
  return { success, fail: clamp(s.fail + 1) };
}
