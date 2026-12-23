import { describe, expect, it } from 'vitest';
import {
  boundsCenter,
  clientMessage,
  drawingBounds,
  prefabAnchor,
  prefabToken,
  snapTurn,
  tokenBounds,
  turnPoint,
  unionBounds,
} from '../src';

const grid = {
  gridSize: 50,
  gridVisible: true,
  gridType: 'square' as const,
  gridOffsetX: 10,
  gridOffsetY: 0,
};

describe('Bausteine', () => {
  it('rechnet Kreise als Mitte und Randpunkt, Rechtecke als Ecken', () => {
    expect(drawingBounds({ kind: 'circle', points: [100, 100, 130, 140] })).toEqual({
      left: 50,
      top: 50,
      right: 150,
      bottom: 150,
    });
    expect(drawingBounds({ kind: 'rect', points: [100, 90, 20, 10] })).toEqual({
      left: 20,
      top: 10,
      right: 100,
      bottom: 90,
    });
  });

  it('umschließt alle Teile und findet die Mitte', () => {
    const b = unionBounds([
      tokenBounds({ x: 25, y: 25, size: 1 }, 50),
      tokenBounds({ x: 200, y: 100, size: 2 }, 50),
    ]);
    expect(b).toEqual({ left: 0, top: 0, right: 250, bottom: 150 });
    expect(boundsCenter(b)).toEqual({ x: 125, y: 75 });
  });

  it('rastet auf der nächsten Feldecke ein, mit Rasterversatz', () => {
    expect(prefabAnchor({ x: 70, y: 30 }, grid)).toEqual({ x: 60, y: 50 });
  });

  it('lässt Figuren der Spieler, Begleiter und Beschworenes draußen', () => {
    const npc = { ownerPlayerId: null };
    expect(prefabToken(npc, null)).toBe(true);
    expect(prefabToken(npc, { ownerPlayerId: null })).toBe(true);
    expect(prefabToken({ ownerPlayerId: 'p1' }, null)).toBe(false);
    expect(prefabToken(npc, { ownerPlayerId: 'p1' })).toBe(false);
    expect(prefabToken(npc, { ownerPlayerId: null, companionOf: 'c1' })).toBe(false);
  });

  it('dreht in Schritten, die zum Raster passen', () => {
    expect(snapTurn(100, 'square')).toBe(90);
    expect(snapTurn(100, 'hex')).toBe(120);
    expect(snapTurn(350, 'square')).toBe(0);
    expect(turnPoint({ x: 2, y: 1 }, 90)).toEqual({ x: -1, y: 2 });
    expect(turnPoint({ x: 2, y: 1 }, 180)).toEqual({ x: -2, y: -1 });
  });

  it('begrenzt Namen und Anzahl im Protokoll', () => {
    const msg = (name: string, n: number) => ({
      type: 'prefab.create',
      sceneId: 's',
      name,
      tokenIds: Array.from({ length: n }, (_, i) => `t${i}`),
      drawingIds: [],
      regionIds: [],
    });
    expect(clientMessage.safeParse(msg('Lager', 50)).success).toBe(true);
    expect(clientMessage.safeParse(msg('  ', 1)).success).toBe(false);
    expect(clientMessage.safeParse(msg('Lager', 51)).success).toBe(false);
  });
});
