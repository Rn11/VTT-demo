import {
  ATTACK_MAX_TARGETS,
  hasD20,
  pairedDamage,
  pairedDamageType,
  type DamageType,
  type AttackRider,
  type OnHitEffect,
  type AttackRange,
  type CoverChoice,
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
  cover: CoverChoice = 'auto',
):
  | {
      targetIds: string[];
      damage?: string;
      damageType?: DamageType;
      onHit?: AttackRider;
      hitEffect?: OnHitEffect;
      range?: AttackRange;
      cover?: CoverChoice;
    }
  | undefined {
  const q = rolls[i];
  // Eine Zauberprobe (Shadowdark) ist kein Angriff.
  if (!q || q.spellDc || !targetIds.length) return undefined;
  if (!hasD20(q.expression) || q.label.endsWith('⚔')) return undefined;
  const damage = pairedDamage(rolls, i);
  const damageType = pairedDamageType(rolls, i);
  return {
    targetIds,
    ...(damage ? { damage } : {}),
    ...(damageType ? { damageType } : {}),
    ...(q.onHit ? { onHit: q.onHit } : {}),
    ...(q.hitEffect ? { hitEffect: q.hitEffect } : {}),
    ...(q.range ? { range: q.range } : {}),
    ...(cover !== 'auto' ? { cover } : {}),
  };
}

/** Namen der Ziele für Hinweise. */
export function targetNames(s: GameState, ids: string[]): string {
  return ids.map((id) => s.tokens[id]?.name || '?').join(', ');
}
