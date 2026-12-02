import type { Scene, Token } from './types';
import { blockingWalls, type Wall } from './walls';

/**
 * Ab dieser Dunkelheit brennt der Server sie für Spieler ins Kartenbild ein: Unbeleuchtetes wird
 * schwarz, sonst ließe sich die Karte unter der nur im Browser gezeichneten Dunkelheit auslesen.
 * Darunter bleibt die Karte bewusst schemenhaft sichtbar (Dämmerung).
 */
export const DARK_BURN_MIN = 0.85;

/** Beleuchteter Kreis in Kartenpixeln (Rand des dämmrigen Lichts). */
export interface LitCircle {
  x: number;
  y: number;
  r: number;
}

export const isDarkBurned = (scene: Pick<Scene, 'darkness'>): boolean =>
  scene.darkness >= DARK_BURN_MIN;

/**
 * Lichtkreise der übergebenen Figuren dieser Szene, wie sie die Karte zeichnet:
 * helles Licht = Radius in Feldern + halbe Figur, dämmriges reicht doppelt so weit.
 */
export function litCircles(
  scene: Pick<Scene, 'id' | 'gridSize'>,
  tokens: readonly Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'light'>[],
): LitCircle[] {
  const out: LitCircle[] = [];
  for (const t of tokens) {
    if (t.sceneId !== scene.id || t.light <= 0) continue;
    const bright = t.light * scene.gridSize + (t.size * scene.gridSize) / 2;
    out.push({ x: Math.round(t.x), y: Math.round(t.y), r: Math.round(2 * bright) });
  }
  return out.sort((a, b) => a.x - b.x || a.y - b.y || a.r - b.r);
}

/**
 * Alles, was das eingebrannte Dunkelbild eines Spielers bestimmt: Lichtkreise, Wände samt
 * geschlossener Türen und die Augen (eigene Figuren) für Sichtlinien – wie die Karte im Browser.
 */
export interface DarkView {
  lights: LitCircle[];
  walls: Wall[];
  /** Eigene Figuren; nur bei Wänden, sonst sieht der Spieler alles Beleuchtete. */
  eyes: { x: number; y: number }[];
}

/**
 * Dunkelsicht der eigenen Figuren: Kreis mit Radius in Feldern + halbe Figur (ohne dämmrigen Saum).
 * Nur der Besitzer sieht sie, andere Spieler nicht.
 */
export function darkvisionCircles(
  scene: Pick<Scene, 'id' | 'gridSize'>,
  tokens: readonly Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'darkvision' | 'ownerPlayerId'>[],
  playerId: string,
): LitCircle[] {
  const out: LitCircle[] = [];
  for (const t of tokens) {
    if (t.sceneId !== scene.id || t.ownerPlayerId !== playerId || !(t.darkvision > 0)) continue;
    const r = t.darkvision * scene.gridSize + (t.size * scene.gridSize) / 2;
    out.push({ x: Math.round(t.x), y: Math.round(t.y), r: Math.round(r) });
  }
  return out;
}

export function darkView(
  scene: Pick<Scene, 'id' | 'gridSize' | 'walls' | 'doors'>,
  tokens: readonly Pick<
    Token,
    'sceneId' | 'x' | 'y' | 'size' | 'light' | 'darkvision' | 'ownerPlayerId'
  >[],
  playerId: string,
): DarkView {
  const walls = blockingWalls(scene.walls, scene.doors);
  const eyes = walls.length
    ? tokens
        .filter((t) => t.sceneId === scene.id && t.ownerPlayerId === playerId)
        .map((t) => ({ x: Math.round(t.x), y: Math.round(t.y) }))
        .sort((a, b) => a.x - b.x || a.y - b.y)
    : [];
  const lights = [...litCircles(scene, tokens), ...darkvisionCircles(scene, tokens, playerId)].sort(
    (a, b) => a.x - b.x || a.y - b.y || a.r - b.r,
  );
  return { lights, walls, eyes };
}

/** Kurzer Schlüssel für eingebrannte Dunkelheit (für Bild-URLs), leer wenn nichts eingebrannt wird. */
export function darkKey(scene: Pick<Scene, 'darkness'>, view: DarkView): string {
  if (!isDarkBurned(scene)) return '';
  const s = JSON.stringify(view);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) + i;
  }
  return `d${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}
