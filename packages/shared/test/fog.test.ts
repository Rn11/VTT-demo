import { describe, expect, it } from 'vitest';
import { fullRect, isRevealed, pointInPolygon, type Fog } from '../src';

const square = (x: number, y: number, s: number) => [x, y, x + s, y, x + s, y + s, x, y + s];

describe('Nebel', () => {
  it('erkennt Punkte im Polygon', () => {
    expect(pointInPolygon(square(0, 0, 10), 5, 5)).toBe(true);
    expect(pointInPolygon(square(0, 0, 10), 15, 5)).toBe(false);
  });

  it('wertet spätere Bereiche vor früheren', () => {
    const fog: Fog = {
      enabled: true,
      shapes: [fullRect('reveal'), { op: 'hide', points: square(0, 0, 10) }],
    };
    expect(isRevealed(fog, 5, 5)).toBe(false);
    expect(isRevealed(fog, 50, 50)).toBe(true);
    expect(isRevealed({ enabled: true, shapes: [] }, 5, 5)).toBe(false);
    expect(isRevealed({ enabled: false, shapes: [] }, 5, 5)).toBe(true);
  });
});
