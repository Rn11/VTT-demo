import { describe, expect, it } from 'vitest';
import { pathCrossesWall } from '../src/walls';
import {
  dedupePath,
  pathMeters,
  exceedsSpeed,
  moveMeters,
  movementLeft,
  speedFromValues,
  turnSpeed,
} from '../src/movement';

describe('Bewegung im Kampf', () => {
  it('liest die Bewegungsrate aus dem Bogen', () => {
    expect(speedFromValues('2014', { speed: 9 })).toBe(9);
    expect(speedFromValues('2014', { speed: '7,5' })).toBe(7.5);
    expect(speedFromValues('2014', { speed: '' })).toBeNull();
    expect(speedFromValues('2014', {})).toBeNull();
    expect(speedFromValues('2014', undefined)).toBeNull();
    expect(speedFromValues('2014', { speed: 'schnell' })).toBeNull();
  });

  it('Spurt verdoppelt, liegend halbiert, gepackt/festgesetzt = 0', () => {
    expect(turnSpeed('2014', 9, [], false)).toBe(9);
    expect(turnSpeed('2014', 9, [], true)).toBe(18);
    expect(turnSpeed('2014', 9, ['prone'], false)).toBe(4.5);
    expect(turnSpeed('2014', 9, ['prone'], true)).toBe(9);
    expect(turnSpeed('2014', 9, ['grappled'], true)).toBe(0);
    expect(turnSpeed('2014', 9, ['restrained'], false)).toBe(0);
    expect(turnSpeed('2014', 9, ['unconscious'], false)).toBe(0);
    expect(turnSpeed('2014', 9, ['poisoned'], false)).toBe(9);
  });

  it('misst Felder, Diagonale zählt wie gerade', () => {
    expect(moveMeters({ x: 0, y: 0 }, { x: 300, y: 0 }, 100, 1.5)).toBe(4.5);
    expect(moveMeters({ x: 0, y: 0 }, { x: 300, y: 200 }, 100, 1.5)).toBe(4.5);
    expect(moveMeters({ x: 0, y: 0 }, { x: 40, y: 0 }, 100, 1.5)).toBe(0.6);
    expect(moveMeters({ x: 0, y: 0 }, { x: 200, y: 0 }, 100, 1.5)).toBe(3);
  });

  it('Restbewegung und Überschreiten', () => {
    expect(movementLeft(9, 4.5)).toBe(4.5);
    expect(movementLeft(9, 12)).toBe(0);
    expect(exceedsSpeed(9, 9)).toBe(false);
    expect(exceedsSpeed(9, 10.5)).toBe(true);
  });
});

describe('Pfade mit Wegpunkten', () => {
  it('summiert Teilstrecken und entfernt doppelte Punkte', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 200 },
      { x: 100, y: 200 },
    ];
    expect(dedupePath(pts)).toHaveLength(3);
    // 2 + 1 Felder à 1,5 m
    expect(pathMeters(pts, 100, 1.5)).toBe(4.5);
  });

  it('erkennt Wände zwischen Wegpunkten', () => {
    const wall: [number, number, number, number] = [50, -10, 50, 10];
    expect(
      pathCrossesWall(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        [wall],
      ),
    ).toBe(true);
    expect(
      pathCrossesWall(
        [
          { x: 0, y: 0 },
          { x: 0, y: 50 },
          { x: 100, y: 50 },
          { x: 100, y: 0 },
        ],
        [wall],
      ),
    ).toBe(false);
  });
});
