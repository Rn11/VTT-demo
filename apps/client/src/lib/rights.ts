import { hasRight, type Me, type PlayerRight } from '@vtt/shared';
import { useGame, type GameState } from './store';

/** Nur zusehen: Zuschauer oder Spieleransicht der SL. */
export const watching = (me: Me | null): boolean =>
  me?.spectator === true || me?.preview !== undefined;

/**
 * Als welcher Spieler darf dieser Browser handeln? In der Spieleransicht als keiner ('' passt auf
 * keinen Besitzer), obwohl `me.playerId` dort den gezeigten Spieler nennt (für dessen Sicht).
 */
export const actorId = (me: Me | null): string => (me?.preview ? '' : (me?.playerId ?? ''));

/** Darf dieser Browser das? SL immer, Zuschauer und Spieleransicht nie, Spieler nach Freigabe der SL (eigene vor Gruppe). */
export function allowed(
  s: Pick<GameState, 'me' | 'adventure' | 'players'>,
  right: PlayerRight,
): boolean {
  if (s.me?.role === 'gm') return true;
  if (!s.me || watching(s.me)) return false;
  if (!s.adventure) return true;
  return hasRight(s.adventure.rights, s.players[s.me.playerId ?? '']?.rights, right);
}

export const useAllowed = (right: PlayerRight): boolean => useGame((s) => allowed(s, right));
/** Bedienelemente ausblenden? (Zuschauer und Spieleransicht der SL) */
export const useSpectator = (): boolean => useGame((s) => watching(s.me));
