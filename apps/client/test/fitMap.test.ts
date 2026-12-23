import { describe, expect, it } from 'vitest';
import { fitMap, type Box } from '../src/components/map/fitMap';

const rail: Box = { left: 12, top: 300, width: 50, height: 500 };
const shown = (
  screen: { width: number; height: number },
  toolbar: Box | null,
  mapWidth: number,
  mapHeight: number,
) => {
  const { scale, x, y } = fitMap(screen, toolbar, { mapWidth, mapHeight });
  return { left: x, top: y, right: x + mapWidth * scale, bottom: y + mapHeight * scale };
};

describe('fitMap', () => {
  it('zeigt die Karte mittig, wenn nichts im Weg ist', () => {
    const wide = { width: 1600, height: 820 };
    expect(shown(wide, rail, 1000, 1000)).toEqual(shown(wide, null, 1000, 1000));
  });

  it('rückt am Rechner neben die Werkzeugleiste', () => {
    const box = shown({ width: 1000, height: 820 }, rail, 2000, 1000);
    expect(box.left).toBeGreaterThanOrEqual(rail.left + rail.width);
    expect(box.right).toBeLessThanOrEqual(1000);
  });

  it('rückt am Handy über eine breite Werkzeugleiste', () => {
    const low: Box = { left: 8, top: 380, width: 200, height: 80 };
    const box = shown({ width: 390, height: 470 }, low, 1000, 1000);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(low.top);
  });

  it('bleibt bei der ganzen Fläche, wenn die Leiste alles bedeckt', () => {
    const all: Box = { left: 0, top: 0, width: 400, height: 400 };
    expect(fitMap({ width: 400, height: 400 }, all, { mapWidth: 10, mapHeight: 10 }).scale).toBe(4);
  });
});
