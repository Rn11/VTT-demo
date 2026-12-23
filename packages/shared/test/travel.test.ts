import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAVEL,
  EMPTY_FOG,
  HOUR,
  cellAt,
  cellCenter,
  cellKey,
  cellLine,
  cellSpec,
  cellSteps,
  cellsAround,
  isRevealed,
  kmPerCell,
  paintTerrain,
  parseCellKey,
  planTravel,
  pointInCell,
  travelSeconds,
  travelTooFar,
  fullRect,
  regridTerrain,
  validFogShape,
  withFogCells,
  type CellSpec,
} from '../src';

const HEX: CellSpec = { type: 'hex', size: 60, x: 13, y: 7 };
const SQUARE: CellSpec = { type: 'square', size: 50, x: 10, y: 20 };
const scene = {
  gridSize: 60,
  gridType: 'hex' as const,
  gridOffsetX: 13,
  gridOffsetY: 7,
  gridDistance: 9,
  gridUnit: 'km',
};

describe('Rasterfelder', () => {
  it.each([HEX, SQUARE])('Mitte und Feld gehören zusammen ($type)', (s) => {
    for (const c of [
      { a: 0, b: 0 },
      { a: 4, b: 3 },
      { a: -2, b: 5 },
    ])
      expect(cellAt(cellCenter(c, s), s)).toEqual(c);
  });

  it.each([HEX, SQUARE])('Punkt im Feld wie die Zuordnung zum nächsten Feld ($type)', (s) => {
    const c = { a: 3, b: 2 };
    const at = cellCenter(c, s);
    for (let dx = -40.5; dx <= 41; dx += 3)
      for (let dy = -40.5; dy <= 41; dy += 3) {
        const p = { x: at.x + dx, y: at.y + dy };
        expect(pointInCell(at, s, p.x, p.y)).toBe(cellKey(cellAt(p, s)) === cellKey(c));
      }
  });

  it.each([HEX, SQUARE])('Linie hat keine Lücken und endet am Ziel ($type)', (s) => {
    const from = { a: 0, b: 0 };
    const to = { a: 7, b: -3 };
    const line = cellLine(from, to, s);
    expect(line).toHaveLength(cellSteps(from, to, s.type));
    expect(line.at(-1)).toEqual(to);
    [from, ...line].forEach((c, i, all) => {
      if (i > 0) expect(cellSteps(all[i - 1]!, c, s.type)).toBe(1);
    });
    expect(cellLine(to, to, s)).toEqual([]);
  });

  it('Umkreis: ein Hexfeld hat 6 Nachbarn, ein Quadrat 8', () => {
    expect(cellsAround({ a: 1, b: 1 }, 1, 'hex')).toHaveLength(7);
    expect(cellsAround({ a: 1, b: 1 }, 1, 'square')).toHaveLength(9);
  });

  it('liest nur gültige Schlüssel', () => {
    expect(parseCellKey('-3,12')).toEqual({ a: -3, b: 12 });
    for (const bad of ['', '1', '1,2,3', '1.5,2', '9999,0', 'a,b'])
      expect(parseCellKey(bad)).toBeNull();
  });
});

describe('Nebel feldweise', () => {
  const at = (a: number, b: number) => cellCenter({ a, b }, HEX);
  const shown = (shapes: ReturnType<typeof withFogCells>, a: number, b: number) =>
    isRevealed({ ...EMPTY_FOG, enabled: true, shapes }, at(a, b).x, at(a, b).y);

  it('deckt genau die Felder auf und wieder zu, ohne dass die Liste wächst', () => {
    let shapes = withFogCells([], 'reveal', HEX, [at(1, 1), at(2, 1)]);
    for (let i = 0; i < 20; i++) {
      shapes = withFogCells(shapes, 'hide', HEX, [at(1, 1)]);
      expect([shown(shapes, 1, 1), shown(shapes, 2, 1), shown(shapes, 3, 1)]).toEqual([
        false,
        true,
        false,
      ]);
      shapes = withFogCells(shapes, 'reveal', HEX, [at(1, 1)]);
      expect(shown(shapes, 1, 1)).toBe(true);
    }
    for (let i = 0; i < 200; i++) shapes = withFogCells(shapes, 'hide', HEX, [at(3, 1)]);
    expect(shapes.length).toBeLessThan(60);
    expect([shown(shapes, 1, 1), shown(shapes, 2, 1), shown(shapes, 3, 1)]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('spätere Formen gehen vor; ein anderes Raster wird nicht vermischt', () => {
    const cover = { op: 'hide' as const, points: [0, 0, 500, 0, 500, 500, 0, 500] };
    const first = withFogCells([], 'reveal', HEX, [at(1, 1)]);
    const covered = [...first, cover];
    expect(shown(covered, 1, 1)).toBe(false);
    expect(shown(withFogCells(covered, 'reveal', HEX, [at(1, 1)]), 1, 1)).toBe(true);
    expect(withFogCells(first, 'reveal', { ...HEX, size: 61 }, [at(1, 1)])).toHaveLength(2);
  });

  it('ein Schritt zurück stellt den Stand davor her', () => {
    const all = [fullRect('reveal')];
    const hidden = withFogCells(all, 'hide', HEX, [at(1, 1)]);
    const again = withFogCells(hidden, 'reveal', HEX, [at(1, 1), at(2, 1)]);
    expect(shown(again, 1, 1)).toBe(true);
    expect(shown(again.slice(0, -1), 1, 1)).toBe(false);
  });

  it('nur Feld-Bereiche dürfen sehr viele Punkte haben', () => {
    const points = Array.from({ length: 1000 }, () => 1);
    expect(validFogShape({ points, cell: HEX })).toBe(true);
    expect(validFogShape({ points })).toBe(false);
  });
});

describe('Reisen', () => {
  const spec = cellSpec(scene);
  const from = cellCenter({ a: 0, b: 0 }, spec);
  const to = cellCenter({ a: 3, b: 0 }, spec);

  it('Tempo und Gelände bestimmen die Dauer', () => {
    // 9 km je Feld bei 4,5 km/h: 2 Std., im Wald doppelt.
    expect(travelSeconds(planTravel(scene, from, [to]))).toBe(6 * HOUR);
    const wood = paintTerrain(DEFAULT_TRAVEL, [{ a: 2, b: 0 }], 'forest');
    const legs = planTravel({ ...scene, travel: wood }, from, [to]);
    expect(legs.map((l) => l.terrain)).toEqual(['plain', 'forest', 'plain']);
    expect(travelSeconds(legs)).toBe(8 * HOUR);
    const fast = { ...scene, travel: { ...wood, pace: 'fast' as const } };
    expect(travelSeconds(planTravel(fast, from, [to]))).toBe(6 * HOUR);
  });

  it('übliches Gelände braucht keinen Eintrag', () => {
    const t = paintTerrain(DEFAULT_TRAVEL, [{ a: 1, b: 0 }], 'swamp');
    expect(t.cells).toEqual({ '1,0': 'swamp' });
    expect(paintTerrain(t, [{ a: 1, b: 0 }], 'plain').cells).toEqual({});
    expect(paintTerrain(t, [{ a: 1, b: 0 }], null).cells).toEqual({});
  });

  it('Gelände bleibt beim Verschieben des Rasters an seiner Stelle', () => {
    const t = paintTerrain(DEFAULT_TRAVEL, [{ a: 4, b: 3 }], 'swamp');
    // Versatz 10 → −1, gespeichert als 49: alle Spalten verschieben sich um eins.
    const moved = regridTerrain(t, SQUARE, { ...SQUARE, x: 49 });
    expect(moved.cells).toEqual({ '3,3': 'swamp' });
    expect(regridTerrain(t, SQUARE, SQUARE)).toBe(t);
  });

  it('rechnet Einheiten um', () => {
    expect(kmPerCell({ gridDistance: 6, gridUnit: 'Meilen' })).toBeCloseTo(9.656);
    expect(kmPerCell({ gridDistance: 1.5, gridUnit: 'm' })).toBeCloseTo(0.0015);
    expect(kmPerCell({ gridDistance: 10, gridUnit: 'km' })).toBe(10);
  });

  it('begrenzt Felder und Dauer', () => {
    const far = cellCenter({ a: 101, b: 0 }, spec);
    expect(travelTooFar(planTravel(scene, from, [far]))).toBe(true);
    expect(travelTooFar(planTravel({ ...scene, gridDistance: 10_000 }, from, [to]))).toBe(false);
    expect(travelTooFar(planTravel(scene, from, [to]))).toBe(false);
  });
});
