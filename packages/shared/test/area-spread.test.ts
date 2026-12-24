import { describe, expect, it } from 'vitest';
import {
  areaForSpell,
  blownClouds,
  difficultExtra,
  areaTerrain,
  fixedCircle,
  inCircle,
  insideArea,
  placedAreas,
  publicAreas,
  signedArea,
  traceOutlines,
  type Door,
  type SpellArea,
  type Wall,
} from '../src';

const G = 50;
const cloud = (p: Partial<SpellArea> = {}): SpellArea => ({
  id: 'a',
  name: 'Nebelwolke',
  x: 200,
  y: 200,
  cells: 4,
  color: '#ffffff',
  affects: 'all',
  side: 'party',
  difficult: false,
  protect: false,
  effect: null,
  air: 'cloud',
  rounds: 10,
  authorId: 'gm',
  caster: 'npc',
  castId: 'm1',
  hidden: false,
  ...p,
});
const scene = (areas: SpellArea[], walls: Wall[] = [], doors: Door[] = []) => ({
  id: 's',
  gridSize: G,
  areas,
  walls,
  doors,
});
const covers = (a: SpellArea, walls: Wall[], x: number, y: number, doors: Door[] = []) =>
  insideArea(fixedCircle(a, scene([], walls, doors)), { x, y }, 1, G);

describe('Wolken ziehen um Ecken', () => {
  // Wand rechts der Mitte, oben offen ab y = 150.
  const wall: Wall = [250, 150, 250, 600];

  it('hinter der freien Kante, so weit der Weg um sie herum reicht', () => {
    // Um die Kante (250|150): 71 px hin, 79 px weiter.
    expect(covers(cloud(), [wall], 275, 225)).toBe(true);
    expect(covers(cloud({ air: undefined }), [wall], 275, 225)).toBe(false);
    // Luftlinie 125 px, Weg um die Kante rund 230 px bei 200 px Reichweite.
    expect(covers(cloud(), [wall], 275, 300)).toBe(false);
    expect(covers(cloud(), [], 275, 300)).toBe(true);
  });

  it('durch die offene Tür in die Breite, bei geschlossener gar nicht', () => {
    const walls: Wall[] = [
      [250, 0, 250, 175],
      [250, 225, 250, 600],
    ];
    const door = (open: boolean) => [{ id: 'd', x1: 250, y1: 175, x2: 250, y2: 225, open }];
    expect(covers(cloud(), walls, 275, 125, door(true))).toBe(true);
    expect(covers(cloud(), walls, 275, 275, door(true))).toBe(true);
    expect(covers(cloud(), walls, 275, 200, door(false))).toBe(false);
    expect(covers(cloud(), walls, 275, 125, door(false))).toBe(false);
  });

  it('dringt nicht durch geschlossene Ecken, auch nicht bei kleinen Lücken', () => {
    const room = (gap: number): Wall[] => [
      [100, 100, 300 - gap, 100],
      [300, 100, 300, 300],
      [300, 300 + gap, 100, 300 + gap],
      [100, 300, 100, 100],
    ];
    for (const gap of [0, 2]) {
      const c = fixedCircle(cloud({ cells: 6 }), scene([], room(gap)));
      for (const [x, y] of [
        [325, 75],
        [325, 325],
        [75, 75],
        [325, 200],
        [200, 75],
      ] as const)
        expect(inCircle(c, { x, y }), `${gap}: ${x}|${y}`).toBe(false);
      expect(inCircle(c, { x: 290, y: 290 })).toBe(true);
    }
  });

  it('um zwei Ecken herum', () => {
    const maze: Wall[] = [
      [250, 100, 250, 600],
      [300, -200, 300, 200],
    ];
    expect(covers(cloud({ cells: 8 }), maze, 325, 150)).toBe(true);
    expect(covers(cloud({ cells: 5 }), maze, 325, 150)).toBe(false);
  });

  it('schwieriges Gelände zählt in überlappenden Teilen nur einmal', () => {
    const placed = placedAreas(scene([cloud({ difficult: true })], [wall]), []);
    const terrain = areaTerrain(placed, 't', 'gm');
    expect(terrain.length).toBeGreaterThan(1);
    expect(
      difficultExtra(
        terrain,
        [
          { x: 175, y: 125 },
          { x: 225, y: 125 },
        ],
        G,
        1.5,
      ),
    ).toBe(1.5);
    expect(
      difficultExtra(
        terrain,
        [
          { x: 275, y: 175 },
          { x: 275, y: 225 },
        ],
        G,
        1.5,
      ),
    ).toBe(1.5);
  });

  it('rechnet auch in großen Verliesen mit vielen Wänden zügig', () => {
    const pillars = Array.from({ length: 200 }, (_, i): Wall[] => {
      const x = (i % 20) * 60;
      const y = Math.floor(i / 20) * 60;
      return [
        [x, y, x + 20, y],
        [x + 20, y, x + 20, y + 20],
        [x + 20, y + 20, x, y + 20],
        [x, y + 20, x, y],
      ];
    }).flat();
    const start = Date.now();
    fixedCircle(cloud({ x: 640, y: 310, cells: 12 }), scene([], pillars));
    expect(Date.now() - start).toBeLessThan(10_000);
  });
});

describe('Umrisslinie', () => {
  it('Kreis: eine Linie mit passender Fläche; Loch läuft andersherum', () => {
    const c = { x: 100, y: 100, r: 80 };
    const d = (p: { x: number; y: number }) => Math.hypot(p.x - c.x, p.y - c.y);
    const disc = traceOutlines(c, 4, (p) => d(p) <= 80);
    expect(disc).toHaveLength(1);
    expect(signedArea(disc[0]!) / (Math.PI * 80 * 80)).toBeCloseTo(1, 1);
    const ring = traceOutlines(c, 4, (p) => d(p) <= 80 && d(p) >= 30).map(signedArea);
    expect(ring.filter((a) => a > 0)).toHaveLength(1);
    expect(ring.filter((a) => a < 0)).toHaveLength(1);
  });
});

describe('Wind', () => {
  const gust = cloud({ id: 'w', shape: 'line', x: 25, y: 200, width: 2, angle: 0, air: 'wind' });
  const blown = (areas: SpellArea[], walls: Wall[] = []) =>
    blownClouds(scene(areas, walls)).map((a) => a.id);

  it('löst Wolken auf, die er berührt, sonst nichts', () => {
    const far = cloud({ id: 'far', x: 900 });
    const web = cloud({ id: 'web', air: undefined });
    expect(blown([cloud(), far, web, gust])).toEqual(['a']);
    expect(blown([cloud(), far])).toEqual([]);
  });

  it('Ring: Wände begrenzen ihn nie, das Innere bleibt frei', () => {
    const ring = cloud({ shape: 'ring', width: 1, difficult: true });
    const c = fixedCircle(ring, scene([], [[250, 0, 250, 600]]));
    expect(c.clip).toBeUndefined();
    expect(inCircle(c, { x: 375, y: 200 })).toBe(true);
    expect(inCircle(c, { x: 200, y: 200 })).toBe(false);
  });

  it('große Flächen in großen Verliesen blockieren nicht', () => {
    const walls = Array.from({ length: 900 }, (_, i): Wall => {
      const [x, y] = [(i % 30) * 130, Math.floor(i / 30) * 130];
      return i % 2 ? [x, y, x + 60, y] : [x, y, x, y + 60];
    });
    const clouds = Array.from({ length: 5 }, (_, i) =>
      cloud({ id: `c${i}`, x: 1000 + 200 * i, y: 1900, cells: 40 }),
    );
    const winds = Array.from({ length: 5 }, (_, i) =>
      cloud({ id: `w${i}`, x: 1000 + 200 * i, y: 9000, cells: 40, air: 'wind' }),
    );
    const start = Date.now();
    expect(blown([...clouds, ...winds], walls)).toEqual([]);
    const c = fixedCircle(clouds[0]!, scene([], walls));
    traceOutlines(c, 6, (p) => inCircle(c, p));
    expect(Date.now() - start).toBeLessThan(10_000);
  });

  it('kommt nicht durch Mauern', () => {
    const wall: Wall = [60, -500, 60, 900];
    expect(blown([cloud({ cells: 2 }), gust])).toEqual(['a']);
    expect(blown([cloud({ cells: 2 }), gust], [wall])).toEqual([]);
  });

  it('Voreinstellungen', () => {
    for (const n of ['Nebelwolke', 'Wolke des Todes', 'Stinkende Wolke', 'Incendiary Cloud'])
      expect(areaForSpell('2014', n)?.air, n).toBe('cloud');
    expect(areaForSpell('2014', 'Windstoß')).toMatchObject({ air: 'wind', width: 2, cells: 12 });
    expect(areaForSpell('2014', 'Windwand')?.air).toBe('wind');
    expect(areaForSpell('2014', 'Netz')?.air).toBeUndefined();
    expect(publicAreas([cloud({ hidden: true }), gust]).map((a) => a.id)).toEqual(['w']);
  });
});
