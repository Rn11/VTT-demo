import type { Combatant } from '@vtt/shared';
import { actorId } from './rights';
import type { GameState } from './store';

/** Gehört der Eintrag (über Charakter oder Figur) dem eigenen Spieler (und darf er handeln)? */
export function isOwn(
  s: Pick<GameState, 'me' | 'characters' | 'tokens'>,
  c: Pick<Combatant, 'tokenId' | 'characterId'>,
): boolean {
  const me = actorId(s.me);
  if (!me) return false;
  const ch = c.characterId ? s.characters[c.characterId] : undefined;
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  return ch?.ownerPlayerId === me || tok?.ownerPlayerId === me;
}
