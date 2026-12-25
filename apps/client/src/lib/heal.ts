import {
  HEAL_MAX_TARGETS,
  isHealing,
  type ActionCost,
  type ItemUse,
  type Message,
} from '@vtt/shared';
import { t } from '../i18n';
import { targetNames } from './attack';
import { withMeta } from './metamagic';
import { send } from './socket';
import type { GameState } from './store';

/**
 * Wen ein heilender Wurf trifft: die ausgewählten Figuren, auch die eigene. Beim Spieler ist oft
 * noch der zuletzt angegriffene Gegner ausgewählt, der zählt nicht. Leer = der Wirkende selbst.
 */
export function healTargets(s: GameState): string[] {
  const isGm = s.me?.role === 'gm';
  return s.selectedTokenIds
    .filter((id) => {
      const tok = s.tokens[id];
      return !!tok && (isGm || tok.stance !== 'foe');
    })
    .slice(0, HEAL_MAX_TARGETS);
}

export const healHint = (s: GameState): string => {
  const ids = healTargets(s);
  return ids.length ? t('healRollHint', { names: targetNames(s, ids) }) : t('healRollSelf');
};

/** Ziele für einen Eintrag des Bogens, falls er heilt. */
export function healField(
  s: GameState,
  it: Parameters<typeof isHealing>[0] | undefined,
): { heal?: { targetIds: string[] } } {
  return it && isHealing(it) ? { heal: { targetIds: healTargets(s) } } : {};
}

/** Heilenden Schnellwurf würfeln. */
export function rollHeal(
  s: GameState,
  o: {
    expression: string;
    label: string;
    as: string;
    hidden: boolean;
    use: ItemUse | undefined;
    concentration: boolean | undefined;
    cost: ActionCost | undefined;
  },
): boolean {
  return send(withMeta({ type: 'dice.roll' as const, ...o, heal: { targetIds: healTargets(s) } }));
}

/** Ziele, die der Betrachter an diesem Wurf noch heilen kann. */
export function openHeals(s: GameState, m: Message): string[] {
  if (!m.heal || !m.roll || m.roll.total <= 0) return [];
  if (m.reactions?.countered?.ok || m.reactions?.saving) return [];
  const isGm = s.me?.role === 'gm';
  return m.heal.targets
    .filter((x) => {
      if (x.done) return false;
      if (!isGm) return !!x.may;
      const tok = s.tokens[x.tokenId];
      return !!tok && (tok.hp !== null || tok.hpMax !== null);
    })
    .map((x) => x.tokenId);
}
