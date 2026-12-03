import {
  ATTACK_MAX_TARGETS,
  hasD20,
  pairedDamage,
  type AttackRider,
  type QuickRoll,
} from '@vtt/shared';
import type { GameState } from './store';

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

/** Angriffsangabe für Schnellwurf `i`: nur W20-Würfe mit Ziel; Schaden aus dem „⚔“-Paar, Zusatzwirkung vom Wurf. */
export function quickAttack(
  rolls: readonly QuickRoll[],
  i: number,
  targetIds: string[],
): { targetIds: string[]; damage?: string; onHit?: AttackRider } | undefined {
  const q = rolls[i];
  if (!q || !targetIds.length || !hasD20(q.expression) || q.label.endsWith('⚔')) return undefined;
  const damage = pairedDamage(rolls, i);
  return {
    targetIds,
    ...(damage ? { damage } : {}),
    ...(q.onHit ? { onHit: q.onHit } : {}),
  };
}

/** Namen der Ziele für Hinweise. */
export function targetNames(s: GameState, ids: string[]): string {
  return ids.map((id) => s.tokens[id]?.name || '?').join(', ');
}
