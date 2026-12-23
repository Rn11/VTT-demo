import { describe, expect, it } from 'vitest';
import {
  difficultExtra,
  enteredRegions,
  newRegionInput,
  playerRegions,
  regionCenter,
  DEFAULT_TRAP,
  type Region,
  arrivalSpot,
} from '../src';

const G = 50;
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const region = (id: string, points: number[], over: Partial<Region> = {}): Region => ({
  ...newRegionInput(points, id),
  id,
  ...over,
});
/** Mitte von Feld n. */
const c = (n: number) => n * G + G / 2;

describe('Regionen', () => {
  it('schwieriges Gelände: jedes betretene Feld darin kostet doppelt', () => {
    const rough = [region('r', rect(0, 0, 2 * G, 10 * G))];
    // Von Feld 3 nach Feld 1: Feld 2 frei, Feld 1 schwierig → +1 Feld.
    expect(
      difficultExtra(
        rough,
        [
          { x: c(3), y: c(0) },
          { x: c(1), y: c(0) },
        ],
        G,
        3,
      ),
    ).toBe(1.5);
    // Ganz darin: alles doppelt.
    expect(
      difficultExtra(
        rough,
        [
          { x: c(1), y: c(0) },
          { x: c(0), y: c(3) },
        ],
        G,
        4.5,
      ),
    ).toBe(4.5);
    // Daneben: nichts.
    expect(
      difficultExtra(
        rough,
        [
          { x: c(5), y: c(0) },
          { x: c(3), y: c(0) },
        ],
        G,
        3,
      ),
    ).toBe(0);
    // Andere Wirkungen zählen nicht.
    const trap = [region('t', rect(0, 0, 2 * G, 10 * G), { effect: 'trap' })];
    expect(
      difficultExtra(
        trap,
        [
          { x: c(3), y: c(0) },
          { x: c(1), y: c(0) },
        ],
        G,
        3,
      ),
    ).toBe(0);
  });

  it('Betreten: Falle auch im Vorbeigehen, Teleport nur am Ziel, Start darin zählt nicht', () => {
    const trap = region('t', rect(2 * G, 0, 3 * G, G), { effect: 'trap', trap: DEFAULT_TRAP });
    const tele = region('p', rect(2 * G, 0, 3 * G, G), { effect: 'teleport' });
    const across = [
      { x: c(0), y: c(0) },
      { x: c(5), y: c(0) },
    ];
    expect(enteredRegions([trap, tele], across, G).map((r) => r.id)).toEqual(['t']);
    const into = [
      { x: c(0), y: c(0) },
      { x: c(2), y: c(0) },
    ];
    expect(enteredRegions([trap, tele], into, G).map((r) => r.id)).toEqual(['t', 'p']);
    const out = [
      { x: c(2), y: c(0) },
      { x: c(5), y: c(0) },
    ];
    expect(enteredRegions([trap, tele], out, G)).toEqual([]);
  });

  it('Spieler: nur sichtbare und Ton-Zonen, ohne Fallenwerte und Ziel', () => {
    const regions = [
      region('a', rect(0, 0, G, G), { effect: 'trap', visible: false, trap: DEFAULT_TRAP }),
      region('b', rect(0, 0, G, G), { effect: 'trap', visible: true, trap: DEFAULT_TRAP }),
      region('c', rect(0, 0, G, G), { effect: 'teleport', targetId: 'd' }),
      region('s', rect(0, 0, G, G), { effect: 'sound', visible: false, soundId: 'x' }),
    ];
    const seen = playerRegions(regions);
    expect(seen.map((r) => r.id)).toEqual(['b', 'c', 's']);
    expect(seen.every((r) => r.trap === null && r.targetId === null)).toBe(true);
    expect(seen[2]!.soundId).toBe('x');
  });

  it('Mitte liegt in der Region', () => {
    expect(regionCenter({ points: rect(0, 0, 100, 50) })).toEqual({ x: 50, y: 25 });
  });
});

describe('Regionen: Grenzen', () => {
  it('riesige Wege bleiben schnell (Abtastung begrenzt)', () => {
    const traps = Array.from({ length: 100 }, (_, i) =>
      region(`t${i}`, rect(i * 10, 0, i * 10 + 5, 5), { effect: 'trap', trap: DEFAULT_TRAP }),
    );
    const path = [
      { x: -100_000, y: -100_000 },
      { x: 100_000, y: 100_000 },
    ];
    const t0 = Date.now();
    enteredRegions(traps, path, 10);
    difficultExtra(
      traps.map((r) => ({ ...r, effect: 'difficult' as const })),
      path,
      10,
      1000,
    );
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe('arrivalSpot', () => {
  const room = { points: [0, 0, 300, 0, 300, 300, 0, 300] };

  it('nimmt die Mitte, wenn sie frei ist', () => {
    expect(arrivalSpot(room, 100, 1, [])).toEqual({ x: 150, y: 150 });
  });

  it('weicht auf ein freies Feld in der Region aus', () => {
    const p = arrivalSpot(room, 100, 1, [{ x: 150, y: 150, size: 1 }]);
    expect(Math.hypot(p.x - 150, p.y - 150)).toBe(100);
  });

  it('rückt die Mitte auf ein Feld, solange das in der Region liegt', () => {
    const stair = { points: [100, 100, 200, 100, 200, 300, 100, 300] };
    const cell = (p: { x: number; y: number }) => ({
      x: Math.floor(p.x / 100) * 100 + 50,
      y: Math.floor(p.y / 100) * 100 + 50,
    });
    const free = [undefined, undefined] as const;
    expect(arrivalSpot(stair, 100, 1, [], ...free)).toEqual({ x: 150, y: 200 });
    expect(arrivalSpot(stair, 100, 1, [], ...free, cell)).toEqual({ x: 150, y: 250 });
    const outside = () => ({ x: 900, y: 900 });
    expect(arrivalSpot(stair, 100, 1, [], ...free, outside)).toEqual({ x: 150, y: 200 });
  });

  it('überspringt unerreichbare Plätze', () => {
    const left = (_: unknown, p: { x: number }) => p.x < 150;
    const p = arrivalSpot(room, 100, 1, [{ x: 150, y: 150, size: 1 }], left);
    expect(p).toEqual({ x: 50, y: 150 });
  });

  it('volle Region: nächstes erlaubtes Feld daneben', () => {
    const stair = { points: [100, 100, 200, 100, 200, 200, 100, 200] };
    const taken = [{ x: 150, y: 150, size: 1 }];
    const p = arrivalSpot(stair, 100, 1, taken, undefined, (q) => q.x > 200);
    expect(p).toEqual({ x: 250, y: 150 });
  });

  it('beachtet die Größe und bleibt bei voller Region in der Mitte', () => {
    expect(arrivalSpot(room, 100, 1, [{ x: 150, y: 150, size: 3 }])).toEqual({ x: 150, y: 150 });
  });
});
