import { describe, expect, it } from 'vitest';
import { easeInOut, pointAlong, routeDuration, routeLength } from '../src/lib/route';

describe('Abgleiten entlang eines Pfads', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it('misst die Länge über alle Teilstrecken', () => {
    expect(routeLength(path)).toBe(200);
    expect(routeLength([{ x: 5, y: 5 }])).toBe(0);
  });

  it('findet den Punkt beim Anteil der Strecke, auch um die Ecke', () => {
    expect(pointAlong(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(path, 0.25)).toEqual({ x: 50, y: 0 });
    expect(pointAlong(path, 0.75)).toEqual({ x: 100, y: 50 });
    expect(pointAlong(path, 1)).toEqual({ x: 100, y: 100 });
  });

  it('Dauer wächst mit der Strecke, bleibt aber in Grenzen', () => {
    expect(routeDuration(0, 100)).toBe(220);
    expect(routeDuration(900, 100)).toBeCloseTo(1000, 0);
    expect(routeDuration(100_000, 100)).toBe(1400);
  });

  it('weiches Anfahren und Abbremsen', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(1)).toBe(1);
  });
});
