import { describe, expect, it } from 'vitest';
import { freeTokenSpot } from '../src/lib/tokenPlacement';

const grid = {
  gridSize: 70,
  gridVisible: true,
  gridType: 'square' as const,
  gridOffsetX: 0,
  gridOffsetY: 0,
};

describe('freeTokenSpot', () => {
  it('nimmt das Feld unter der Mitte, wenn es frei ist', () => {
    expect(freeTokenSpot({ x: 100, y: 100 }, [], grid)).toEqual({ x: 105, y: 105 });
  });

  it('weicht auf ein Nachbarfeld aus, wenn dort schon eine Figur steht', () => {
    const p = freeTokenSpot({ x: 100, y: 100 }, [{ x: 105, y: 105 }], grid);
    expect(p).not.toEqual({ x: 105, y: 105 });
    expect(Math.max(Math.abs(p.x - 105), Math.abs(p.y - 105))).toBe(70);
  });

  it('legt vier neue Figuren auf vier verschiedene Felder', () => {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 4; i++) placed.push(freeTokenSpot({ x: 500, y: 500 }, placed, grid));
    expect(new Set(placed.map((p) => `${p.x},${p.y}`)).size).toBe(4);
  });

  it('beachtet den Rasterversatz', () => {
    const moved = { ...grid, gridOffsetX: 20, gridOffsetY: 10 };
    expect(freeTokenSpot({ x: 100, y: 100 }, [], moved)).toEqual({ x: 125, y: 115 });
  });

  it('ohne Raster ebenfalls versetzt', () => {
    const free = { ...grid, gridVisible: false };
    const a = freeTokenSpot({ x: 10, y: 10 }, [], free);
    const b = freeTokenSpot({ x: 10, y: 10 }, [a], free);
    expect(a).toEqual({ x: 10, y: 10 });
    expect(b).not.toEqual(a);
  });
});
