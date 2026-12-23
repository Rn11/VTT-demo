import type { Token } from '@vtt/shared';
import { send } from './socket';
import type { GameState } from './store';

const NAME_MAX = 60;
const ADD_MAX = 50;

/** Figuren als Kampfteilnehmer eintragen; wer schon im Kampf ist, bleibt unberührt. */
export function addTokensToCombat(s: GameState, ids: readonly string[]): void {
  const chars = Object.values(s.characters);
  const inCombat = new Set(s.combat.combatants.map((c) => c.tokenId));
  const entries = ids
    .flatMap((id): Token[] => (s.tokens[id] && !inCombat.has(id) ? [s.tokens[id]] : []))
    .map((tok) => ({
      name: (tok.name || '?').slice(0, NAME_MAX),
      tokenId: tok.id,
      characterId:
        tok.characterId ??
        chars.find((c) => c.name === tok.name && c.ownerPlayerId === tok.ownerPlayerId)?.id ??
        null,
      hidden: tok.hidden,
    }))
    .slice(0, ADD_MAX);
  if (entries.length > 0) send({ type: 'combat.add', entries });
}
