import type { Scene, Token } from './types';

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

/** Kurzer Schlüssel für eingebrannte Dunkelheit (für Bild-URLs), leer wenn nichts eingebrannt wird. */
export function darkKey(scene: Pick<Scene, 'darkness'>, lit: readonly LitCircle[]): string {
  if (!isDarkBurned(scene)) return '';
  const s = lit.map((c) => `${c.x}.${c.y}.${c.r}`).join('_');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `d${(h >>> 0).toString(36)}`;
}
