import type { DarkSight, DarkView, Door, Scene, Token, Wall } from '@vtt/shared';
import {
  darkSight,
  darkView,
  inSightLine,
  isDarkBurned,
  isRevealed,
  seesInDark,
  sightReach,
} from '@vtt/shared';

/*
 * Was ein Spieler auf der aktiven Szene wahrnimmt – serverseitig, damit nichts aus der Dunkelheit
 * oder unter dem Nebel im WebSocket-Verkehr landet. Gleiche Geometrie wie das eingebrannte Kartenbild.
 */

/** Spieler ertasten Wände und Türen bis zu so vielen Feldern um eigene Figuren (auch im Dunkeln). */
export const FEEL_CELLS = 3;
/** Höchstens so viele Prüfpunkte je Wandstück. */
const MAX_WALL_SAMPLES = 1000;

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

  /** Bekannte Teilstücke einer Wand (lange Wände verraten so nicht ihren Verlauf im Dunkeln). */
  const knownPieces = ([x1, y1, x2, y2]: Wall): Wall[] => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.min(MAX_WALL_SAMPLES, Math.max(1, Math.ceil(len / pad)));
    const at = (i: number): [number, number] => {
      const k = Math.max(0, Math.min(n, i)) / n;
      return [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k];
    };
    const pieces: Wall[] = [];
    let start = -1;
    for (let i = 0; i <= n + 1; i++) {
      const known = i <= n && knows(...at(i));
      if (known && start < 0) start = i;
      if (!known && start >= 0) {
        // Ein Prüfabstand Rand: so schließen die Stücke den Sichtbereich sicher ab.
        const whole = start === 0 && i === n + 1;
        pieces.push(whole ? [x1, y1, x2, y2] : [...at(start - 1), ...at(i)]);
        start = -1;
      }
    }
    return pieces;
  };
  const knowsSegment = (w: Wall): boolean => knownPieces(w).length > 0;
  const everything = !dark && !scene.fog.enabled;

  return {
    // Lichtquellen sieht man von weitem, aber nur in Sichtlinie (nicht durch Wände).
    seesToken: (t) => {
      if (!dark) return true;
      const r = (t.size * grid) / 2;
      return t.light > 0 ? inSightLine(dark, t.x, t.y, r) : seesInDark(dark, t.x, t.y, r);
    },
    walls: (list) => (everything ? [...list] : list.flatMap(knownPieces)),
    doors: (list) =>
      everything ? [...list] : list.filter((d) => knowsSegment([d.x1, d.y1, d.x2, d.y2])),
  };
}
