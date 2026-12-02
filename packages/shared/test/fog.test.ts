import { describe, expect, it } from 'vitest';
import {
  clientMessage,
  fullRect,
  isRevealed,
  pointInPolygon,
  pointInStroke,
  type Fog,
} from '../src';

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

describe('Nebel-Pinsel', () => {
  it('trifft Punkte im Abstand des Radius um die Linie', () => {
    const line = [0, 0, 100, 0];
    expect(pointInStroke(line, 10, 50, 9)).toBe(true);
    expect(pointInStroke(line, 10, 50, 11)).toBe(false);
    expect(pointInStroke(line, 10, 107, 0)).toBe(true); // runde Enden
    expect(pointInStroke([5, 5], 3, 7, 5)).toBe(true); // einzelner Tupfer
  });

  it('deckt per Pinsel auf und zu', () => {
    const fog: Fog = {
      enabled: true,
      shapes: [
        { op: 'reveal', points: [0, 0, 100, 0], brush: 20 },
        { op: 'hide', points: [50, 0], brush: 5 },
      ],
    };
    expect(isRevealed(fog, 10, 10)).toBe(true);
    expect(isRevealed(fog, 50, 2)).toBe(false);
    expect(isRevealed(fog, 10, 30)).toBe(false);
  });

  it('erlaubt Pinsel mit einem Punkt, Polygone erst ab drei Ecken', () => {
    const add = (a: object) =>
      clientMessage.safeParse({ type: 'fog.update', sceneId: 's', add: a });
    expect(add({ op: 'reveal', points: [1, 2], brush: 10 }).success).toBe(true);
    expect(add({ op: 'reveal', points: [1, 2, 3, 4] }).success).toBe(false);
    expect(add({ op: 'reveal', points: [1, 2], brush: 1 }).success).toBe(false);
    expect(add({ op: 'reveal', points: [1, 2], brush: 1e9 }).success).toBe(false);
  });
});
