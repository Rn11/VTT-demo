import { formatTerm, sumTerms, type RolledDiceTerm, type RollResult } from './dice';
import { holdsFeat } from './feats-2024';
import type { Character } from './types';

/**
 * Wilder Angreifer (Talent, D&D 5e): einmal je Zug die Schadenswürfel der Waffe noch einmal werfen
 * und das bessere Ergebnis nehmen. Ausführung: server/casterFeatures.ts.
 */
export const isSavage = (c: Pick<Character, 'templateId' | 'values'>): boolean =>
  c.templateId === 'dnd5e' && holdsFeat(c.values, 'savageAttacker');

/** Würfel der Waffe: der erste Würfelteil des Schadens (Kampfrausch und Marken stehen dahinter). */
const weaponTerm = (roll: RollResult): RolledDiceTerm | undefined =>
  roll.terms.find((t): t is RolledDiceTerm => t.type === 'dice');

/** Was noch einmal zu würfeln ist; null = der Schaden hat keine Würfel. */
export function savageDice(roll: RollResult): string | null {
  const term = weaponTerm(roll);
  return term ? formatTerm({ ...term, sign: 1 }, true) : null;
}

/** Neue Würfel gegen die alten halten; die schlechteren bleiben gestrichen stehen. */
export function savageRoll(roll: RollResult, again: RollResult): RollResult {
  const old = weaponTerm(roll);
  const fresh = weaponTerm(again);
  if (!old || !fresh) return roll;
  const better = fresh.subtotal > old.subtotal;
  const [won, lost] = better ? [fresh, old] : [old, fresh];
  const dropped = lost.rolls.map((d) => ({ ...d, kept: false }));
  const next: RolledDiceTerm = {
    ...old,
    rolls: better ? [...dropped, ...won.rolls] : [...won.rolls, ...dropped],
    subtotal: won.subtotal,
  };
  const terms = roll.terms.map((t) => (t === old ? next : t));
  return { ...roll, terms, total: sumTerms(terms) };
}
