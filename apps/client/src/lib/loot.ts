import {
  LOOT_TITLE_MAX,
  lootFromSheet,
  newLootInput,
  type LootInput,
  type Token,
} from '@vtt/shared';
import type { GameState } from './store';

/** Besiegter NSC als Beute: Münzen und Gegenstände aus seinem Bogen, noch verborgen. */
export function lootDraft(
  s: Pick<GameState, 'characters' | 'scenes'>,
  token: Pick<Token, 'x' | 'y' | 'size' | 'name' | 'sceneId' | 'characterId'>,
): LootInput {
  const grid = s.scenes[token.sceneId]?.gridSize ?? 0;
  // Ins Feld rechts daneben: Figur und Beute bleiben beide anklickbar.
  const beside = grid * (token.size / 2 + 0.5);
  const sheet = token.characterId ? s.characters[token.characterId] : undefined;
  return {
    ...newLootInput(token.x + beside, token.y),
    title: token.name.trim().slice(0, LOOT_TITLE_MAX).trim(),
    icon: 'body',
    ...(sheet ? lootFromSheet(sheet) : {}),
  };
}
