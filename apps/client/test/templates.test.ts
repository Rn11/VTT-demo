import { describe, expect, it } from 'vitest';
import {
  CONE_HALF_ANGLE,
  conePolygon,
  pointInTemplate,
  pointInsideTemplate,
  seededRandom,
  templateSize,
} from '../src/components/map/templates';

describe('Flächen-Schablonen', () => {
  it('Kegel ist am Ende so breit wie lang', () => {
    const poly = conePolygon([0, 0, 100, 0]);
    const ys = poly.filter((_, i) => i % 2 === 1);
    // Sehne des Bogens ≈ 2·L·sin(Halbwinkel) ≈ 89 (Breite am Rand des Kreisbogens).
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(200 * Math.sin(CONE_HALF_ANGLE), 3);
    expect(poly.slice(0, 2)).toEqual([0, 0]);
  });

  it('Punkte liegen innerhalb der Schablone', () => {
    const rnd = seededRandom('x');
    for (let i = 0; i < 200; i++) {
      const c = pointInTemplate('cone', [10, 10, 10, 110], rnd(), rnd());
      expect(Math.hypot(c.x - 10, c.y - 10)).toBeLessThanOrEqual(100 + 1e-9);
      expect(Math.abs(Math.atan2(c.x - 10, c.y - 10))).toBeLessThanOrEqual(CONE_HALF_ANGLE + 1e-9);
      const b = pointInTemplate('burst', [0, 0, 30, 40], rnd(), rnd());
      expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(templateSize([0, 0, 30, 40]) + 1e-9);
    }
  });

  it('Zufall ist pro Startwert reproduzierbar', () => {
    const a = seededRandom('abc');
    const b = seededRandom('abc');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRandom('abd')()).not.toBe(seededRandom('abc')());
  });

  it('erkennt Figuren in Explosion und Kegel', () => {
    expect(pointInsideTemplate('burst', [0, 0, 100, 0], 0, 99)).toBe(true);
    expect(pointInsideTemplate('burst', [0, 0, 100, 0], 0, 101)).toBe(false);
    expect(pointInsideTemplate('cone', [0, 0, 100, 0], 90, 10)).toBe(true);
    expect(pointInsideTemplate('cone', [0, 0, 100, 0], 20, 40)).toBe(false);
    expect(pointInsideTemplate('cone', [0, 0, 100, 0], -10, 0)).toBe(false);
  });
});
