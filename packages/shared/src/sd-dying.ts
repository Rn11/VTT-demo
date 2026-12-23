import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character, Condition } from './types';

/**
 * Sterben in Shadowdark: Bei 0 TP bewusstlos und im Sterben (Zustand `dying`). Am Ende des ersten
 * eigenen Zugs würfelt der Server die Sterbeuhr (1W4 + KO, mindestens 1), danach läuft sie je Zug
 * eine Runde ab; eine natürliche 20 bringt die Figur mit 1 TP zurück. Bei 0 ist sie tot.
 */

/** Bogenfeld der Sterbeuhr (Runden); leer = noch nicht gewürfelt. */
export const DEATH_TIMER_KEY = 'deathTimer';
export const STABILIZE_DC = 15;

export const deathTimerExpression = (c: Pick<Character, 'values'>): string => {
  const con = abilityModifier(fieldNumber(c.values['con']) ?? 10);
  return con ? `1d4${signed(con)}` : '1d4';
};

/** Verbleibende Runden, null = Uhr noch nicht gewürfelt. */
export function deathTimer(c: Pick<Character, 'values'>): number | null {
  const n = fieldNumber(c.values[DEATH_TIMER_KEY]);
  return n !== null && n > 0 ? n : null;
}

/** Liegt der Shadowdark-Bogen im Sterben? */
export const sdDying = (
  c: Pick<Character, 'templateId'> & { conditions: readonly Condition[] },
): boolean => c.templateId === 'shadowdark' && c.conditions.includes('dying');
