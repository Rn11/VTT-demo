import type { DarkSight, DarkView, Door, Scene, Token, Wall } from '@vtt/shared';
import { darkSight, darkView, isDarkBurned, isRevealed, seesInDark, sightReach } from '@vtt/shared';

/*
 * Was ein Spieler auf der aktiven Szene wahrnimmt – serverseitig, damit nichts aus der Dunkelheit
 * oder unter dem Nebel im WebSocket-Verkehr landet. Gleiche Geometrie wie das eingebrannte Kartenbild.
 */

/** Spieler ertasten Wände und Türen bis zu so vielen Feldern um eigene Figuren (auch im Dunkeln). */
export const FEEL_CELLS = 3;
/** Höchstens so viele Prüfpunkte je Wandstück. */
const MAX_WALL_SAMPLES = 64;

/** Sieht ein Spieler diese fremde Figur trotz Nebel? (Eigene: immer, versteckte: nie.) */
export function tokenUnderFogVisible(
  t: Pick<Token, 'hidden' | 'sceneId' | 'ownerPlayerId' | 'x' | 'y'>,
  playerId: string,
  activeSceneId: string | null,
  fog: Scene['fog'] | null,
): boolean {
  if (t.hidden || t.sceneId !== activeSceneId) return false;
  if (t.ownerPlayerId === playerId) return true;
  return !fog || isRevealed(fog, t.x, t.y);
}

/** Licht, Wände und Augen für das Dunkelbild eines Spielers (Lichter aller Figuren, die er sieht). */
export function playerDarkView(scene: Scene, tokens: readonly Token[], playerId: string): DarkView {
  const seen = tokens.filter((t) => tokenUnderFogVisible(t, playerId, scene.id, scene.fog));
  return darkView(scene, seen, playerId);
}

export interface PlayerSight {
  /** Sieht der Spieler diese (fremde, nicht versteckte, nicht vernebelte) Figur in der Dunkelheit? */
  seesToken(t: Pick<Token, 'x' | 'y' | 'size' | 'light'>): boolean;
  /** Wände/Türen, die der Spieler kennen darf (am Sichtbereich oder in Reichweite eigener Figuren). */
  walls(list: readonly Wall[]): Wall[];
  doors(list: readonly Door[]): Door[];
}

/** Sicht eines Spielers auf der Szene (Figuren: alle der Szene, auch für ihn unsichtbare). */
export function playerSight(scene: Scene, tokens: readonly Token[], playerId: string): PlayerSight {
  const burned = isDarkBurned(scene);
  const dark: DarkSight | null = burned
    ? darkSight(playerDarkView(scene, tokens, playerId), sightReach(scene))
    : null;
  const own = tokens.filter(
    (t) => t.sceneId === scene.id && t.ownerPlayerId === playerId && !t.hidden,
  );
  const grid = scene.gridSize;
  const pad = grid / 2;

  const revealed = (x: number, y: number): boolean => {
    const fog = scene.fog;
    if (!fog.enabled) return true;
    return [
      [0, 0],
      [pad, 0],
      [-pad, 0],
      [0, pad],
      [0, -pad],
    ].some(([dx, dy]) => isRevealed(fog, x + dx!, y + dy!));
  };
  const felt = (x: number, y: number): boolean =>
    own.some((t) => Math.hypot(t.x - x, t.y - y) <= FEEL_CELLS * grid + (t.size * grid) / 2);
  const knows = (x: number, y: number): boolean =>
    revealed(x, y) && (!dark || felt(x, y) || seesInDark(dark, x, y, pad));

  const knowsSegment = ([x1, y1, x2, y2]: Wall): boolean => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.min(MAX_WALL_SAMPLES, Math.max(1, Math.ceil(len / pad)));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      if (knows(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k)) return true;
    }
    return false;
  };
  const everything = !dark && !scene.fog.enabled;

  return {
    seesToken: (t) => !dark || t.light > 0 || seesInDark(dark, t.x, t.y, (t.size * grid) / 2),
    walls: (list) => (everything ? [...list] : list.filter(knowsSegment)),
    doors: (list) =>
      everything ? [...list] : list.filter((d) => knowsSegment([d.x1, d.y1, d.x2, d.y2])),
  };
}
