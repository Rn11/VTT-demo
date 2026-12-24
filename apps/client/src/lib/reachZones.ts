import { meleeReaches, reachCells, withinReach, type Scene, type Token } from '@vtt/shared';
import type { GameState } from './store';

export interface ReachZone {
  x: number;
  y: number;
  /** Größe der Figur in Feldern. */
  size: number;
  /** Reichweite in Feldern ab dem Rand der Figur. */
  cells: number;
  foe: boolean;
}

type Point = { x: number; y: number };
type Stage = Pick<GameState, 'me' | 'combat' | 'tokens' | 'characters'>;

const sheetOf = (s: Stage, t: Token) => (t.characterId ? s.characters[t.characterId] : undefined);

const reachesOf = (s: Stage, t: Token): number[] => {
  const sheet = sheetOf(s, t);
  return sheet ? meleeReaches(sheet) : [];
};

const ofPlayers = (s: Stage, t: Token): boolean =>
  t.ownerPlayerId !== null || (sheetOf(s, t)?.ownerPlayerId ?? null) !== null;

/** Rahmen je Reichweite; gleich viele Felder nur einmal. */
const zonesOf = (t: Token, at: Point, reaches: number[], scene: Scene, foe: boolean): ReachZone[] =>
  [...new Set(reaches.map((r) => reachCells(r, scene)))].map((cells) => ({
    x: at.x,
    y: at.y,
    size: t.size,
    cells,
    foe,
  }));

/**
 * Nahkampfreichweiten beim Ziehen der Figur `id` von `from` nach `to`, nur im Kampf: die eigene; für
 * die SL dazu die der Gegner, in deren Reichweite die Figur stand oder jetzt steht. Spieler sehen nie
 * die eines Gegners: Sie verriete dessen Waffen.
 */
export function reachZones(
  s: Stage,
  scene: Scene,
  id: string,
  from: Point,
  to: Point,
): ReachZone[] {
  const mover = s.tokens[id];
  if (!s.combat.active || !mover) return [];
  const own = zonesOf(mover, to, reachesOf(s, mover), scene, false);
  if (s.me?.role !== 'gm') return own;
  const side = ofPlayers(s, mover);
  const foes = Object.values(s.tokens).flatMap((t) => {
    if (t.sceneId !== scene.id || t.hp === 0 || t.id === id || ofPlayers(s, t) === side) return [];
    const near = reachesOf(s, t).filter((r) =>
      [from, to].some((p) => withinReach(t, { ...mover, ...p }, r, scene)),
    );
    return zonesOf(t, t, near, scene, true);
  });
  return [...foes, ...own];
}
