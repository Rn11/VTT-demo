import { absentOwners, type Character, type Token } from '@vtt/shared';
import type { GameState } from './store';

type Seats = Pick<GameState, 'players'>;

/** Spielt diesen Charakter heute niemand („heute nicht dabei“, ohne Vertretung)? */
export const sheetSitsOut = (s: Seats, c: Pick<Character, 'ownerPlayerId'>): boolean =>
  c.ownerPlayerId !== null && absentOwners(Object.values(s.players)).has(c.ownerPlayerId);

/** Dasselbe für eine Figur (über sie selbst oder ihren Bogen). */
export function tokenSitsOut(
  s: Seats & Pick<GameState, 'characters'>,
  t: Pick<Token, 'ownerPlayerId' | 'characterId'>,
): boolean {
  const sheet = t.characterId ? s.characters[t.characterId] : undefined;
  return sheetSitsOut(s, { ownerPlayerId: t.ownerPlayerId ?? sheet?.ownerPlayerId ?? null });
}

/** Der wirkliche Besitzer: Beim Vertreter steht in `ownerPlayerId` er selbst. */
export const realOwner = (x: Pick<Token, 'ownerPlayerId' | 'standInFor'>): string | null =>
  x.standInFor ?? x.ownerPlayerId;
