import type { Token } from '@vtt/shared';
import { isOwn } from './ownTurn';
import type { GameState } from './store';

/** Mindestgröße eines Kartenfelds beim Sprung zur Figur (px): groß genug für den Finger. */
const MIN_CELL_PX = 44;

type OwnView = Pick<GameState, 'me' | 'characters' | 'tokens' | 'combat' | 'selectedTokenId'>;

/** Eigene Figuren der Szene: zuerst wer am Zug ist, dann die gewählte, dann Charaktere vor Begleitern. */
export function ownTokens(s: OwnView, sceneId: string): Token[] {
  const { active, currentId, combatants } = s.combat;
  const current = active ? combatants.find((c) => c.id === currentId) : undefined;
  const rank = (tok: Token): number => {
    if (current?.tokenId === tok.id) return 0;
    if (s.selectedTokenId === tok.id) return 1;
    return tok.characterId ? 2 : 3;
  };
  return Object.values(s.tokens)
    .filter(
      (tok) =>
        tok.sceneId === sceneId && isOwn(s, { tokenId: tok.id, characterId: tok.characterId }),
    )
    .sort((a, b) => rank(a) - rank(b));
}

/** Ziel des Sprungs: die wichtigste Figur; steht eine schon in der Mitte, die nächste. */
export function jumpTarget<T extends { x: number; y: number }>(
  own: readonly T[],
  center: { x: number; y: number },
  gridSize: number,
): T | undefined {
  const at = own.findIndex((p) => Math.hypot(p.x - center.x, p.y - center.y) < gridSize / 2);
  return own[(at + 1) % own.length];
}

/** Maßstab für den Sprung: heranholen, wenn Felder zu klein wären, sonst lassen. */
export const jumpScale = (scale: number, gridSize: number): number =>
  Math.max(scale, MIN_CELL_PX / gridSize);
