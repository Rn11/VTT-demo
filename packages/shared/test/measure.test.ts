import { describe, expect, it } from 'vitest';
import { hexCenter, hexDistance, measure } from '../src';

describe('Messen', () => {
  it('zählt Diagonalen wie gerade Felder', () => {
    expect(measure(0, 0, 210, 140, 70, 1.5)).toEqual({ cells: 3, distance: 4.5 });
  });

  it('rundet auf ganze Felder', () => {
    expect(measure(0, 0, 100, 0, 70, 5)).toEqual({ cells: 1, distance: 5 });
    expect(measure(0, 0, 20, 0, 70, 5)).toEqual({ cells: 0, distance: 0 });
  });
});

describe('Hex-Raster', () => {
  it('rastet auf Feldmitten und zählt Hex-Felder', () => {
    expect(hexCenter(2, 3, 70)).toEqual({ x: 0, y: 0 });
    const next = hexCenter(70, 0, 70);
    expect(next.x).toBeCloseTo(70);
    expect(hexDistance(0, 0, 140, 0, 70)).toBe(2);
    expect(measure(0, 0, 140, 0, 70, 5, 'hex')).toEqual({ cells: 2, distance: 10 });
  });
});
