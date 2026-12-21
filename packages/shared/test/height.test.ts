import { describe, expect, it } from 'vitest';
import {
  adjacent,
  cellsBetween,
  floorsOf,
  heightInUnits,
  lightAt,
  litCircles,
  radiusAtHeight,
  sameBuilding,
  viewOf,
  type Condition,
  type Scene,
} from '../src';

const g = 50;
const at = (x: number, elevation?: number, size = 1) => ({ x, y: 0, size, elevation });

describe('Höhe: Abstand', () => {
  it('zählt den Höhenunterschied wie die Diagonale (der größere Wert gilt)', () => {
    expect(cellsBetween(at(0), at(50, 1), g)).toBe(1);
    expect(cellsBetween(at(0), at(50, 6), g)).toBe(6);
    expect(cellsBetween(at(0), at(400, 6), g)).toBe(8);
    expect(cellsBetween(at(0, -3), at(50, 3), g)).toBe(6);
  });

  it('gleiche Höhe ändert nichts', () => {
    expect(cellsBetween(at(0, 6), at(150, 6), g)).toBe(cellsBetween(at(0), at(150), g));
    expect(adjacent(at(0, 6), at(50, 6), g)).toBe(true);
  });

  it('Nahkampf nur bis ein Feld darüber; große Figuren reichen höher', () => {
    expect(adjacent(at(0), at(50, 1), g)).toBe(true);
    expect(adjacent(at(0), at(50, 2), g)).toBe(false);
    expect(adjacent(at(0, 0, 3), at(50, 3), g)).toBe(true);
  });

  it('zeigt die Höhe in Szeneneinheiten', () => {
    expect(heightInUnits(6, { gridDistance: 1.5 })).toBe(9);
    expect(heightInUnits(2, { gridDistance: 5 })).toBe(10);
  });
});

describe('Höhe: Licht und Sinne', () => {
  const scene = {
    id: 's',
    gridSize: g,
    darkness: 1,
    walls: [],
    doors: [],
  } as unknown as Scene;
  const torch = { sceneId: 's', x: 0, y: 0, size: 1, light: 4 };
  const token = (x: number, over: object = {}) => ({
    sceneId: 's',
    x,
    y: 0,
    size: 1,
    light: 0,
    darkvision: 0,
    conditions: [] as Condition[],
    ...over,
  });

  it('Licht reicht als Kugel', () => {
    expect(radiusAtHeight(500, 6, g)).toBe(400);
    expect(radiusAtHeight(100, 6, g)).toBe(0);
    expect(lightAt(scene, [torch], 50, 0)).toBe('bright');
    expect(lightAt(scene, [torch], 50, 0, [], 6)).toBe('dim');
    expect(lightAt(scene, [torch], 50, 0, [], 20)).toBe('dark');
  });

  it('Kartenbild ohne Höhe unverändert, mit Zielhöhe kleinerer Kreis', () => {
    const high = { ...torch, elevation: 6 };
    expect(litCircles(scene, [high])).toEqual(litCircles(scene, [torch]));
    expect(litCircles(scene, [high], 0)[0]!.r).toBeLessThan(litCircles(scene, [torch], 0)[0]!.r);
    expect(litCircles(scene, [torch], 50)).toEqual([]);
  });

  it('Dunkelsicht erreicht kein Ziel hoch darüber', () => {
    const elf = token(0, { darkvision: 12 });
    expect(viewOf(scene, [], elf, token(100))).toBe('obscured');
    expect(viewOf(scene, [], elf, token(100, { elevation: 20 }))).toBe('none');
  });
});

describe('Stockwerke', () => {
  const s = (id: string, building?: string, floor = 0) => ({
    id,
    ...(building ? { level: { building, floor } } : {}),
  });

  it('listet von oben nach unten, nur dasselbe Gebäude', () => {
    const all = [s('eg', 'a', 0), s('x', 'b', 5), s('ug', 'a', -1), s('og', 'a', 1), s('frei')];
    expect(floorsOf(all, all[0]!).map((f) => f.id)).toEqual(['og', 'eg', 'ug']);
    expect(floorsOf(all, all[4]!)).toEqual([]);
    expect(sameBuilding(all[0]!, all[2]!)).toBe(true);
    expect(sameBuilding(all[4]!, all[4]!)).toBe(false);
  });
});
