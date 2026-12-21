import type { PlayerRight } from '@vtt/shared';
import { useGame, type GameState } from './store';

/** Darf dieser Browser das? SL immer, Zuschauer nie, Spieler nach Freigabe der SL. */
export function allowed(s: Pick<GameState, 'me' | 'adventure'>, right: PlayerRight): boolean {
  if (s.me?.role === 'gm') return true;
  if (!s.me || s.me.spectator) return false;
  return s.adventure?.rights[right] !== false;
}

export const useAllowed = (right: PlayerRight): boolean => useGame((s) => allowed(s, right));
export const useSpectator = (): boolean => useGame((s) => s.me?.spectator === true);
