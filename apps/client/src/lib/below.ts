import {
  floorBelow,
  openingRect,
  openingsOf,
  tokensBelow,
  type Below,
  type Scene,
} from '@vtt/shared';
import type { GameState } from './store';

/**
 * Blick durch Öffnungen auf das Stockwerk darunter. Spieler bekommen ihn fertig vom Server; die SL
 * kennt beide Stockwerke und rechnet selbst (sieht alles, auch Verstecktes).
 */
export function belowView(
  s: Pick<GameState, 'me' | 'below' | 'scenes' | 'tokens'>,
  scene: Scene,
): Below | null {
  if (s.me?.role !== 'gm') return s.below?.sceneId === scene.id ? s.below : null;
  const openings = openingsOf(scene, true);
  const floor = openings.length ? floorBelow(Object.values(s.scenes), scene) : null;
  if (!floor) return null;
  const rect = floor.mapAssetId ? openingRect(openings, scene, floor) : null;
  const key = [
    floor.mapAssetId,
    floor.gridSize,
    floor.gridOffsetX,
    floor.gridOffsetY,
    floor.mapWidth,
    floor.mapHeight,
    scene.gridSize,
    scene.gridOffsetX,
    scene.gridOffsetY,
    ...openings.flatMap((r) => r.points),
  ].join(',');
  return {
    sceneId: scene.id,
    map: rect && { key: shortHash(key), rect },
    tokens: tokensBelow(openings, scene, floor, Object.values(s.tokens), () => true),
  };
}

function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length.toString(36)}${(h >>> 0).toString(36)}`;
}
