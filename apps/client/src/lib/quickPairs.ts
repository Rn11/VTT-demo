import type { QuickRoll } from '@vtt/shared';

/** Endung der Schadenswürfe („Krummsäbel ⚔“ gehört zum Angriff „Krummsäbel“). */
const DAMAGE_SUFFIX = ' ⚔';

/** Name der Waffe zu einem reinen Schadenswurf; null bei allen anderen Würfen. */
export const damageOf = (label: string): string | null =>
  label.endsWith(DAMAGE_SUFFIX) ? label.slice(0, -DAMAGE_SUFFIX.length) : null;

/** Steht der Schadenswurf `i` direkt hinter seinem Angriff? Dann teilen sich beide eine Gruppe. */
export function followsAttack(rolls: readonly QuickRoll[], i: number): boolean {
  const name = damageOf(rolls[i]?.label ?? '');
  return name !== null && rolls[i - 1]?.label === name;
}
