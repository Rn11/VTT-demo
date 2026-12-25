import { canShake, isSleepPool, type Combat, type Token } from '@vtt/shared';
import { t } from '../i18n';
import { targetNames } from './attack';
import { saveTargets } from './save';
import { currentSpeaker } from './speaker';
import type { GameState } from './store';

/** Zustände, die von selbst enden: Schlaf nach TP würfeln und wachrütteln (Regeln: shared/endings.ts). */

/** Wen der Schlaf nach TP erfassen kann; ohne Auswahl bleibt es ein einfacher Wurf. */
export function sleepTargets(s: GameState, caster: string): { sleep?: { targetIds: string[] } } {
  const targetIds = saveTargets(s, caster);
  return targetIds.length ? { sleep: { targetIds } } : {};
}

/** Ziele für einen Eintrag des Bogens, falls er Schlaf nach TP ist. */
export const sleepField = (
  s: GameState,
  it: Parameters<typeof isSleepPool>[0],
  caster: string,
): ReturnType<typeof sleepTargets> => (isSleepPool(it) ? sleepTargets(s, caster) : {});

export const sleepHint = (s: GameState, caster: string): string => {
  const ids = saveTargets(s, caster);
  return ids.length ? t('sleepRollHint', { names: targetNames(s, ids) }) : t('sleepRollNone');
};

/** Lässt sich diese Figur wachrütteln (Effekt im Kampf oder an der Figur)? */
export function shakeable(s: { combat: Combat }, tok: Token | undefined): boolean {
  if (!tok) return false;
  const { combatants } = s.combat;
  const inFight =
    combatants.find((c) => c.tokenId === tok.id) ??
    combatants.find((c) => !!tok.characterId && c.characterId === tok.characterId);
  return canShake(tok, s.combat.active ? inFight?.effects : undefined);
}

/** Wer im Kartenmenü wachrüttelt: der gewählte Sprecher, nie das Ziel selbst. */
export function shakerFor(tok: Token | undefined): string | null {
  const as = currentSpeaker();
  return !as || !tok || as === tok.id || as === tok.characterId ? null : as;
}
