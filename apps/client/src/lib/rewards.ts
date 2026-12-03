import { monsterXp, type Character, type Combatant } from '@vtt/shared';
import type { GameState } from './store';

/** Vorschlag für die Belohnung aus dem laufenden Kampf. */
export interface RewardDraft {
  /** EP aller Monster im Kampf (D&D 5e). */
  xp: number;
  monsters: number;
  /** Beteiligte Spielercharaktere. */
  participants: string[];
}

const sheetOf = (s: GameState, c: Combatant): Character | undefined => {
  const id = c.characterId ?? (c.tokenId ? s.tokens[c.tokenId]?.characterId : null);
  return id ? s.characters[id] : undefined;
};

/** EP der Monster und beteiligte Spielercharaktere des Kampfs. */
export function rewardDraft(s: GameState): RewardDraft {
  const sheets = s.combat.combatants.map((c) => sheetOf(s, c)).filter((c) => c !== undefined);
  const xps = sheets.map(monsterXp).filter((x): x is number => x !== null);
  const participants = [
    ...new Set(sheets.filter((c) => c.ownerPlayerId !== null).map((c) => c.id)),
  ];
  return { xp: xps.reduce((a, b) => a + b, 0), monsters: xps.length, participants };
}

/** Spielercharaktere, sortiert nach Name. */
export function playerCharacters(characters: GameState['characters']): Character[] {
  return Object.values(characters)
    .filter((c) => c.ownerPlayerId !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}
