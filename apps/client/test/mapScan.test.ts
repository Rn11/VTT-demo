import { describe, expect, it } from 'vitest';
import { distanceToSegment } from '@vtt/shared';
import { toGray, type Gray } from '../src/lib/mapScan/gray';
import { findGrid } from '../src/lib/mapScan/grid';
import { withoutThin } from '../src/lib/mapScan/mask';
import {
  bestSensitivity,
  openProposals,
  pickProposal,
  placementOf,
  proposalsIn,
} from '../src/lib/mapScan/proposal';
import { findWalls, type Segment, type WallScan } from '../src/lib/mapScan/walls';

const FLOOR = 200;
const ROCK = 20;

/** Leeres Bild, in das Rechtecke gemalt werden. */
function canvas(w: number, h: number, fill = FLOOR) {
  const img: Gray = { w, h, data: new Uint8Array(w * h).fill(fill) };
  const rect = (x: number, y: number, rw: number, rh: number, v: number) => {
    for (let j = Math.max(0, y); j < Math.min(h, y + rh); j++)
      for (let i = Math.max(0, x); i < Math.min(w, x + rw); i++) img.data[j * w + i] = v;
  };
  return { img, rect };
}

/** Fester Zufall: Körnung, damit das Bild nicht künstlich glatt ist. */
function grainy(img: Gray, amount: number): Gray {
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return {
    ...img,
    data: img.data.map((v) => Math.min(255, Math.max(0, v + (next() - 0.5) * amount))),
  };
}

const scan = (patch: Partial<WallScan> = {}): WallScan => ({
  cell: 40,
  sensitivity: 50,
  light: false,
  thin: false,
  limit: 1000,
  ...patch,
});
const total = (list: Segment[]) =>
  list.reduce((s, [a, b, c, d]) => s + Math.hypot(c - a, d - b), 0);
/** Hält eine der Strecken den Weg von a nach b auf? */
const blocks = (list: Segment[], a: [number, number], b: [number, number]) =>
  list.some(([x1, y1, x2, y2]) => {
    const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
      Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    return (
      side(x1, y1, x2, y2, ...a) !== side(x1, y1, x2, y2, ...b) &&
      side(...a, ...b, x1, y1) !== side(...a, ...b, x2, y2)
    );
  });

describe('findWalls', () => {
  it('umrandet einen Raum im Fels mit wenigen geraden Strecken', () => {
    const { img, rect } = canvas(480, 400, ROCK);
    rect(80, 80, 320, 240, FLOOR);
    const walls = findWalls(grainy(img, 30), scan());
    expect(walls.length).toBeLessThanOrEqual(8);
    expect(walls.every(([x1, y1, x2, y2]) => x1 === x2 || y1 === y2)).toBe(true);
    for (const out of [
      [240, 10],
      [240, 390],
      [10, 200],
      [470, 200],
    ] as [number, number][])
      expect(blocks(walls, [240, 200], out)).toBe(true);
  });

  it('macht aus einer schmalen Mauer eine Mittellinie und lässt den Durchgang offen', () => {
    const { img, rect } = canvas(480, 400);
    rect(236, 0, 8, 160, ROCK);
    rect(236, 240, 8, 160, ROCK);
    const walls = findWalls(img, scan());
    expect(walls).toHaveLength(2);
    for (const [x1, , x2] of walls) {
      expect(Math.abs(x1 - 240)).toBeLessThan(2);
      expect(Math.abs(x2 - 240)).toBeLessThan(2);
    }
    expect(blocks(walls, [100, 80], [400, 80])).toBe(true);
    expect(blocks(walls, [100, 200], [400, 200])).toBe(false);
  });

  it('schließt an Kreuzungen lückenlos an', () => {
    const { img, rect } = canvas(480, 400);
    rect(236, 0, 8, 400, ROCK);
    rect(0, 196, 480, 8, ROCK);
    const walls = findWalls(img, scan());
    const ends = walls.flatMap(([a, b, c, d]) => [`${a}|${b}`, `${c}|${d}`]);
    const crossing = ends.filter((e) => ends.filter((f) => f === e).length === 4);
    expect(crossing.length).toBe(4);
  });

  it('übersieht Rasterlinien und kleine Möbel, nimmt dünne Striche aber auf Wunsch', () => {
    const { img, rect } = canvas(480, 400);
    for (let v = 0; v < 480; v += 40) {
      rect(v, 0, 1, 400, 90);
      rect(0, v, 480, 1, 90);
    }
    rect(300, 300, 24, 24, ROCK);
    rect(394, 0, 12, 400, ROCK);
    rect(100, 60, 2, 280, ROCK);
    const thick = findWalls(img, scan());
    expect(thick).toHaveLength(1);
    expect(Math.abs(thick[0]![0] - 400)).toBeLessThan(2);
    const thin = findWalls(img, scan({ thin: true }));
    const near = (x: number) => thin.some((s) => distanceToSegment(x, 200, s) < 3);
    expect([near(101), near(400), near(200), near(312)]).toEqual([true, true, false, false]);
  });

  it('findet helle Wände auf dunklem Plan', () => {
    const { img, rect } = canvas(480, 400, ROCK);
    rect(0, 196, 480, 8, 240);
    expect(findWalls(img, scan())).not.toEqual([]);
    const walls = findWalls(img, scan({ light: true }));
    expect(walls).toHaveLength(1);
    expect(total(walls)).toBeGreaterThan(470);
  });

  it('kommt mit einfarbigen und winzigen Bildern zurecht', () => {
    expect(findWalls(canvas(200, 200).img, scan())).toEqual([]);
    expect(findWalls(canvas(1, 1).img, scan())).toEqual([]);
    expect(findGrid(canvas(1, 1).img, 10, 40)).toEqual([]);
    expect(findGrid(canvas(400, 400).img, 10, 40)).toEqual([]);
  });
});

describe('bestSensitivity', () => {
  it('trennt Mauern vom ähnlich dunklen Boden', () => {
    // Heller Hof daneben: Die natürliche Grenze läge zwischen Hof und Boden, nicht an der Mauer.
    const { img, rect } = canvas(800, 480, 90);
    rect(400, 0, 400, 480, 220);
    rect(100, 100, 200, 14, ROCK);
    rect(100, 360, 200, 14, ROCK);
    rect(100, 100, 14, 274, ROCK);
    rect(286, 100, 14, 274, ROCK);
    const noisy = grainy(img, 40);
    const sensitivity = bestSensitivity(noisy, { cell: 40, light: false, thin: false });
    const walls = findWalls(noisy, scan({ sensitivity }));
    expect(blocks(walls, [200, 240], [200, 440])).toBe(true);
    expect(blocks(walls, [200, 240], [20, 240])).toBe(true);
  });
});

describe('findGrid', () => {
  const lines = (size: number, ox: number, oy: number) => {
    const { img, rect } = canvas(900, 700, 150);
    for (let x = ox; x < 900; x += size) rect(Math.round(x), 0, 1, 700, 120);
    for (let y = oy; y < 700; y += size) rect(0, Math.round(y), 900, 1, 120);
    return grainy(img, 40);
  };

  it('misst Größe und Versatz blasser Linien, auch krumme', () => {
    for (const [size, ox, oy] of [
      [50, 0, 0],
      [43.7, 12, 30],
    ] as const) {
      const [best] = findGrid(lines(size, ox, oy), 10, size * 1.01);
      expect(Math.abs(best!.size - size)).toBeLessThan(0.1);
      const off = (a: number, b: number) => Math.abs(((a - b + size * 1.5) % size) - size / 2);
      expect(off(best!.x, ox)).toBeLessThan(1.5);
      expect(off(best!.y, oy)).toBeLessThan(1.5);
    }
  });

  it('meldet nichts bei bloßer Körnung oder einzelnen Mauern', () => {
    const { img, rect } = canvas(900, 700, 150);
    rect(200, 100, 10, 500, 20);
    rect(500, 100, 10, 500, 20);
    rect(200, 100, 300, 10, 20);
    expect(findGrid(grainy(img, 40), 10, 70)).toEqual([]);
  });
});

describe('Vorschlag bearbeiten', () => {
  const box: Segment[] = [
    [0, 0, 50, 0],
    [50, 0, 50, 50],
    [50, 50, 0, 50],
    [0, 50, 0, 0],
  ];
  const long: Segment[] = [
    [200, 0, 200, 400],
    [200, 400, 600, 400],
  ];
  const all = [...box, ...long];

  it('ein Klick löscht kleine Umrisse ganz, lange Wände stückweise', () => {
    expect(pickProposal(all, { x: 25, y: 3 }, 10, 40)).toHaveLength(4);
    expect(pickProposal(all, { x: 203, y: 100 }, 10, 40)).toEqual([long[0]]);
    expect(pickProposal(all, { x: 120, y: 200 }, 10, 40)).toEqual([]);
  });

  it('der Rahmen nimmt nur, was ganz darin liegt', () => {
    expect(proposalsIn(all, { x: 210, y: 60 }, { x: -5, y: -5 })).toEqual(box);
  });

  it('lässt Gelöschtes und vorhandene Wände und Türen weg', () => {
    const scene = {
      walls: [[199, 0, 199, 400]] as [number, number, number, number][],
      doors: [{ id: 'd', x1: 0, y1: 0, x2: 50, y2: 0, open: false }],
      gridSize: 40,
    };
    expect(openProposals(all, [box[1]!], scene)).toEqual([box[2], box[3], long[1]]);
  });

  it('glättet gemessene Raster und beachtet die Grenzen', () => {
    expect(placementOf({ size: 70.01, x: 1.2, y: 69.5 }, 2240)).toEqual({
      gridSize: 70,
      gridOffsetX: 0,
      gridOffsetY: 0,
    });
    expect(placementOf({ size: 69.8, x: 80, y: 20 }, 2240)).toEqual({
      gridSize: 69.8,
      gridOffsetX: 10.2,
      gridOffsetY: 20,
    });
    // Bild geht in 80er-Feldern auf: 79,9 ist ein Messfehler, sonst nicht.
    expect(placementOf({ size: 79.9, x: 0, y: 0 }, 1600, 1120)?.gridSize).toBe(80);
    expect(placementOf({ size: 79.9, x: 0, y: 0 }, 1610, 1120)?.gridSize).toBe(79.9);
    expect(placementOf({ size: 900, x: 0, y: 0 }, 5000)).toBeNull();
  });
});

it('toGray wertet Durchsichtiges als dunkel', () => {
  expect([...toGray([255, 255, 255, 255, 255, 255, 255, 0], 2, 1).data]).toEqual([255, 0]);
});

it('withoutThin lässt Flächen unverändert', () => {
  const on = new Uint8Array(100);
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) on[y * 10 + x] = 1;
  const dirty = on.slice();
  dirty[80] = dirty[81] = dirty[82] = 1;
  expect(withoutThin({ w: 10, h: 10, on: dirty }, 3).on).toEqual(on);
});
