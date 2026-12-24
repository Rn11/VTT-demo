import type { Character } from '@vtt/shared';
import { useGame, type GameState } from './store';

/** Zaubert die SL mit einem Monster, das kein Spieler sieht? Dann bleibt auch der Zauber verdeckt. */
export function castsHidden(
  s: Pick<GameState, 'me' | 'tokens'>,
  c: Pick<Character, 'id' | 'ownerPlayerId'>,
): boolean {
  if (s.me?.role !== 'gm' || c.ownerPlayerId) return false;
  const own = Object.values(s.tokens).filter((tok) => tok.characterId === c.id);
  return own.length > 0 && own.every((tok) => tok.hidden);
}

/** Vorgabe der Zauberknöpfe; `fixed` = an der Stelle selbst gewählt (Zug des Monsters). */
export const useCastHidden = (c: Character, fixed?: boolean): boolean =>
  useGame((s) => fixed ?? castsHidden(s, c));
