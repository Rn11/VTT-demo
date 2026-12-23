import type { Character, Token } from '@vtt/shared';

type Place = { sceneId: string; x: number; y: number };

/**
 * Wer die Beute vermutlich nimmt: der Charakter, dessen Figur am nächsten steht. Ohne Figur in
 * dieser Szene der erste der Liste.
 */
export function nearestTaker(
  movers: readonly Pick<Character, 'id'>[],
  tokens: readonly Pick<Token, 'characterId' | 'sceneId' | 'x' | 'y'>[],
  at: Place,
): string | undefined {
  const near = tokens
    .filter((tok) => tok.sceneId === at.sceneId && movers.some((c) => c.id === tok.characterId))
    .map((tok) => ({ id: tok.characterId!, gap: Math.hypot(tok.x - at.x, tok.y - at.y) }))
    .sort((a, b) => a.gap - b.gap);
  return near[0]?.id ?? movers[0]?.id;
}
