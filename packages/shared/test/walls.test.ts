import { describe, expect, it } from 'vitest';
import { pointInPolygon as inside } from '../src/fog';
import {
  crossesWall,
  distanceToSegment,
  visibilityPolygon,
  wallsFromPolyline,
  type Wall,
} from '../src/walls';

describe('Wände', () => {
  it('zerlegt Wandzüge in Strecken und lässt Nullstrecken weg', () => {
    expect(wallsFromPolyline([0, 0, 10, 0, 10, 0, 10, 10])).toEqual([
      [0, 0, 10, 0],
      [10, 0, 10, 10],
    ]);
  });

  it('ohne Wände ist der Sichtbereich ein Kreis', () => {
    const poly = visibilityPolygon(100, 100, 50, []);
    expect(inside(poly, 140, 100)).toBe(true);
    expect(inside(poly, 160, 100)).toBe(false);
  });

  it('eine Wand verdeckt, was dahinter liegt', () => {
    const wall: Wall = [120, 50, 120, 150];
    const poly = visibilityPolygon(100, 100, 100, [wall]);
    expect(inside(poly, 110, 100)).toBe(true);
    expect(inside(poly, 150, 100)).toBe(false);
    expect(inside(poly, 60, 100)).toBe(true);
    // seitlich an der Wand vorbei bleibt sichtbar
    expect(inside(poly, 125, 185)).toBe(true);
  });

  it('ein geschlossener Raum lässt nichts hinaus', () => {
    const room = wallsFromPolyline([50, 50, 150, 50, 150, 150, 50, 150, 50, 50]);
    const poly = visibilityPolygon(100, 100, 500, room);
    expect(inside(poly, 140, 140)).toBe(true);
    expect(inside(poly, 200, 100)).toBe(false);
    expect(inside(poly, 100, 10)).toBe(false);
  });

  it('Licht direkt auf einer Wand (Tür) leuchtet trotzdem', () => {
    const wall: Wall = [100, 0, 100, 200];
    const poly = visibilityPolygon(100, 100, 50, [wall]);
    expect(inside(poly, 130, 100)).toBe(true);
    expect(inside(poly, 70, 100)).toBe(true);
  });

  it('ignoriert ferne Wände', () => {
    const far: Wall = [1000, 0, 1000, 10];
    expect(visibilityPolygon(0, 0, 50, [far], 8)).toHaveLength(16);
  });
});

describe('Wege durch Wände', () => {
  const wall: Wall = [100, 0, 100, 200];
  it('erkennt Kreuzen, nicht aber Wege daneben oder ab der Wand', () => {
    expect(crossesWall(50, 100, 150, 100, [wall])).toBe(true);
    expect(crossesWall(50, 100, 90, 100, [wall])).toBe(false);
    expect(crossesWall(50, 250, 150, 250, [wall])).toBe(false);
    expect(crossesWall(100, 100, 150, 100, [wall])).toBe(false);
    expect(crossesWall(50, 100, 50, 100, [wall])).toBe(false);
    expect(crossesWall(50, 100, 150, 100, [])).toBe(false);
  });

  it('auch lange Wege direkt neben der Wand und Wege bis auf die Wand', () => {
    expect(crossesWall(95, 100, 100_095, 100, [wall])).toBe(true);
    expect(crossesWall(99.99, 100, 1000, 100, [wall])).toBe(true);
    expect(crossesWall(50, 100, 100, 100, [wall])).toBe(true);
  });
});

it('Abstand Punkt–Strecke', () => {
  expect(distanceToSegment(0, 0, [10, -5, 10, 5])).toBe(10);
  expect(distanceToSegment(13, 9, [10, -5, 10, 5])).toBe(5);
});
