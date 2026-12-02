import { describe, expect, it } from 'vitest';
import { measure } from '../src';

describe('Messen', () => {
  it('zählt Diagonalen wie gerade Felder', () => {
    expect(measure(0, 0, 210, 140, 70, 1.5)).toEqual({ cells: 3, distance: 4.5 });
  });

  it('rundet auf ganze Felder', () => {
    expect(measure(0, 0, 100, 0, 70, 5)).toEqual({ cells: 1, distance: 5 });
    expect(measure(0, 0, 20, 0, 70, 5)).toEqual({ cells: 0, distance: 0 });
  });
});
