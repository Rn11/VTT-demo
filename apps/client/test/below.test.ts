import { describe, expect, it } from 'vitest';
import type { Below, Region, Scene, Token } from '@vtt/shared';
import { belowView } from '../src/lib/below';

type State = Parameters<typeof belowView>[0];

const hole = {
  id: 'r',
  effect: 'opening',
  visible: false,
  points: [0, 0, 200, 0, 200, 200, 0, 200],
} as unknown as Region;
const base = {
  gridSize: 50,
  gridOffsetX: 0,
  gridOffsetY: 0,
  gridType: 'square',
  mapWidth: 400,
  mapHeight: 400,
};
const up = {
  ...base,
  id: 'og',
  level: { building: 'b', floor: 1 },
  regions: [hole],
} as unknown as Scene;
const down = {
  ...base,
  id: 'eg',
  level: { building: 'b', floor: 0 },
  regions: [],
  mapAssetId: 'karte',
} as unknown as Scene;
const ork = { id: 'o', sceneId: 'eg', name: 'Ork', x: 100, y: 100, size: 1 } as unknown as Token;
const state = (role: 'gm' | 'player', below: Below | null = null, scenes = [up, down]): State =>
  ({
    me: { role },
    below,
    scenes: Object.fromEntries(scenes.map((s) => [s.id, s])),
    tokens: { o: ork },
  }) as unknown as State;

describe('Blick durch Öffnungen im Browser', () => {
  it('SL rechnet selbst, auch durch verborgene Öffnungen', () => {
    const v = belowView(state('gm'), up)!;
    expect(v.tokens.map((t) => t.name)).toEqual(['Ork']);
    expect(v.map!.rect).toEqual({ x: 0, y: 0, w: 200, h: 200 });
  });

  it('SL: neuer Bild-Schlüssel bei anderer Karte, null ohne Stockwerk darunter', () => {
    const other = { ...down, mapAssetId: 'andere' } as Scene;
    const key = (s: State) => belowView(s, up)!.map!.key;
    expect(key(state('gm', null, [up, other]))).not.toBe(key(state('gm')));
    expect(belowView(state('gm', null, [up]), up)).toBeNull();
  });

  it('Spieler nehmen nur, was der Server für diese Szene schickt', () => {
    const sent: Below = { sceneId: 'og', map: null, tokens: [] };
    expect(belowView(state('player'), up)).toBeNull();
    expect(belowView(state('player', sent), up)).toBe(sent);
    expect(belowView(state('player', { ...sent, sceneId: 'x' }), up)).toBeNull();
  });
});
