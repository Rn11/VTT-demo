import { ATTACK_MAX_TARGETS } from '@vtt/shared';
import type { GameState } from './store';

export { quickAttack } from '@vtt/shared';

/** Ausgewählte Figuren als Angriffsziele (ohne den Angreifer selbst bzw. eigene Figuren). */
export function attackTargets(s: GameState, speaker: string | null): string[] {
  const me = s.me;
  return s.selectedTokenIds
    .filter((id) => {
      const tok = s.tokens[id];
      if (!tok) return false;
      if (me?.role !== 'gm') return tok.ownerPlayerId !== me?.playerId;
      return speaker === null || (tok.id !== speaker && tok.characterId !== speaker);
    })
    .slice(0, ATTACK_MAX_TARGETS);
}

/** Namen der Ziele für Hinweise. */
export function targetNames(s: GameState, ids: string[]): string {
  return ids.map((id) => s.tokens[id]?.name || '?').join(', ');
}
