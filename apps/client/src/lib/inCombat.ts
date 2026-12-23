import type { Character } from '@vtt/shared';
import type { GameState } from './store';

/** Steht der Bogen (direkt oder über seine Figur) in der laufenden Zugfolge? */
export const inCombat = (s: GameState, sheet: Character): boolean =>
  s.combat.active &&
  s.combat.combatants.some(
    (c) =>
      c.characterId === sheet.id || (!!c.tokenId && s.tokens[c.tokenId]?.characterId === sheet.id),
  );
