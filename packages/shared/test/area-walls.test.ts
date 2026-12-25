import { describe, expect, it } from 'vitest';
import {
  areaForSpell,
  areaPresetCells,
  circleOutline,
  circleRevealed,
  difficultExtra,
  areaTerrain,
  entersArea,
  fixedCircle,
  heatCircle,
  inCircle,
  inHeat,
  insideArea,
  obscuredBetween,
  obscurers,
  placedAreas,
  publicAreas,
  shapeCircle,
  stopAtWall,
  viewOf,
  type Door,
  type SpellArea,
  type Wall,
} from '../src';

const G = 50;
const area = (p: Partial<SpellArea> = {}): SpellArea => ({
  id: 'a',
  name: 'Nebelwolke',
  x: 200,
  y: 200,
  cells: 2,
  color: '#ffffff',
  affects: 'all',
  side: 'party',
  difficult: false,
  protect: false,
  effect: null,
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
  darkness: 0,
  areas,
  walls,
  doors,
});
const at = (x: number, y: number, elevation = 0) => ({ x, y, elevation, size: 1 });

describe('Ringwand', () => {
  const ring = { shape: 'ring', x: 200, y: 200, cells: 2, width: 1 } as const;
  const c = shapeCircle(ring, G);

  it('trifft den Ring, nicht das Innere und nicht daneben', () => {
    const hit = (x: number, y: number) => insideArea(c, { x, y }, 1, G);
    expect([hit(175, 175), hit(125, 175), hit(275, 225), hit(325, 175)]).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('Betreten: hinein, hinaus und quer hindurch, nicht beim Bewegen im Innern', () => {
    const enters = (a: [number, number], b: [number, number]) =>
      entersArea(c, [at(...a), at(...b)], 1, G);
    expect(enters([25, 175], [175, 175])).toBe(true);
    expect(enters([175, 175], [425, 175])).toBe(true);
    expect(enters([25, 175], [425, 175])).toBe(true);
    expect(enters([175, 175], [225, 225])).toBe(false);
    expect(enters([25, 25], [425, 25])).toBe(false);
  });

  it('schwieriges Gelände zählt nur im Ring', () => {
    const [p] = placedAreas(scene([area({ ...ring, difficult: true })]), []);
    const terrain = areaTerrain([p!], 't', 'gm');
    expect(difficultExtra(terrain, [at(180, 200), at(220, 200)], G, 3)).toBe(0);
    expect(difficultExtra(terrain, [at(110, 200), at(140, 200)], G, 3)).toBe(3);
  });

  it('bleibt im Nebel, solange nur ihr leeres Inneres aufgedeckt ist', () => {
    const fog = (r: number) => ({
      enabled: true,
      shapes: [
        {
          op: 'reveal' as const,
          points: [200 - r, 200 - r, 200 + r, 200 - r, 200 + r, 200 + r, 200 - r, 200 + r],
        },
      ],
    });
    expect(circleRevealed(fog(20), c, G)).toBe(false);
    expect(circleRevealed(fog(80), c, G)).toBe(true);
  });
});

describe('Gedrehter Würfel', () => {
  it('dreht sich um seine Mitte', () => {
    const c = shapeCircle({ shape: 'cube', x: 200, y: 200, cells: 4, angle: 45 }, G);
    expect(c.x).toBeCloseTo(200);
    expect(c.y).toBeCloseTo(200);
    expect(inCircle(c, { x: 330, y: 200 })).toBe(true);
    expect(inCircle(c, { x: 290, y: 290 })).toBe(false);
  });
});

describe('Hitzeseite', () => {
  const effect = { ability: 'dex', dc: 14, half: true, trigger: 'end' } as const;
  const hot = (p: Partial<SpellArea>, x: number, y: number, elevation = 0) => {
    const [placed] = placedAreas(scene([area({ effect, width: 1, ...p })]), []);
    return inHeat(placed!, at(x, y, elevation), G);
  };

  it('Linie: zwei Felder auf der gewählten Seite, für jede Richtung', () => {
    const line = { shape: 'line', x: 225, y: 225, cells: 4 } as const;
    const right = { ...line, angle: 0, heat: { side: 'right', cells: 2 } } as const;
    expect([275, 325, 375, 175].map((y) => hot(right, 275, y))).toEqual([true, true, false, false]);
    const left = { ...line, angle: 0, heat: { side: 'left', cells: 2 } } as const;
    expect([175, 125, 75, 275].map((y) => hot(left, 275, y))).toEqual([true, true, false, false]);
    // Nach unten gezogen liegt rechts auf der Karte links.
    const down = { ...right, angle: 90 };
    expect([hot(down, 175, 275), hot(down, 275, 275)]).toEqual([true, false]);
    expect(hot(right, 275, 275, 4)).toBe(false);
  });

  it('Ring: innen oder außen', () => {
    const ring = { shape: 'ring', cells: 3 } as const;
    const inside = { ...ring, heat: { side: 'right', cells: 2 } } as const;
    const outside = { ...ring, heat: { side: 'left', cells: 2 } } as const;
    expect([hot(inside, 225, 225), hot(inside, 375, 225)]).toEqual([true, false]);
    expect([hot(outside, 225, 225), hot(outside, 375, 225)]).toEqual([false, true]);
  });

  it('geht nicht durch Mauern', () => {
    const fire = area({
      shape: 'line',
      x: 225,
      y: 225,
      cells: 4,
      angle: 0,
      heat: { side: 'right', cells: 2 },
    });
    const [p] = placedAreas(scene([fire], [[0, 300, 600, 300]]), []);
    expect(inHeat(p!, at(275, 275), G)).toBe(true);
    expect(inHeat(p!, at(275, 325), G)).toBe(false);
  });

  it('nur Wände haben eine', () => {
    expect(heatCircle({ x: 0, y: 0, cells: 2 }, { side: 'left', cells: 2 }, G)).toBeNull();
  });
});

describe('Wände halten Wolken auf', () => {
  const wall: Wall = [250, 0, 250, 400];
  const cloud = area({ cells: 3 });
  const covers = (x: number, y: number, walls: Wall[], doors: Door[] = [], a = cloud) =>
    insideArea(fixedCircle(a, scene([], walls, doors)), { x, y }, 1, G);

  it('dahinter wirkt sie nicht, davor unverändert', () => {
    expect(covers(275, 200, [])).toBe(true);
    expect(covers(275, 200, [wall])).toBe(false);
    expect(covers(225, 200, [wall])).toBe(true);
    // Genau am Rand (3 Felder) zählt noch.
    expect(covers(50, 200, [wall])).toBe(true);
  });

  it('Türen und Fenster halten sie nur geschlossen auf, niedrige Wände gar nicht', () => {
    const door = (kind: Door['kind'], isOpen: boolean): Door =>
      ({ id: 'd', x1: 250, y1: 0, x2: 250, y2: 400, kind, open: isOpen }) as Door;
    expect(covers(275, 200, [], [door('door', false)])).toBe(false);
    expect(covers(275, 200, [], [door('window', false)])).toBe(false);
    expect(covers(275, 200, [], [door('door', true)])).toBe(true);
    expect(covers(275, 200, [[250, 0, 250, 400, 1]])).toBe(true);
  });

  it('gilt für Würfel und Kegel, nicht für Zauberwände', () => {
    const cube = area({ shape: 'cube', cells: 4 });
    expect(covers(275, 225, [wall], [], cube)).toBe(false);
    const cone = area({ shape: 'cone', cells: 4, angle: 0 });
    expect(covers(325, 200, [wall], [], cone)).toBe(false);
    const line = area({ shape: 'line', cells: 4, angle: 0 });
    expect(covers(300, 200, [wall], [], line)).toBe(true);
  });

  it('Mitte genau auf einer Wand: nur die übrigen Wände begrenzen', () => {
    const through: Wall = [200, 0, 200, 400];
    expect(covers(275, 200, [through])).toBe(true);
    expect(covers(275, 200, [through, wall])).toBe(false);
  });

  it('Betreten durch die Wand entfernt zählt erst an der Wolke', () => {
    const c = fixedCircle(cloud, scene([], [wall]));
    expect(entersArea(c, [at(400, 200), at(275, 200)], 1, G)).toBe(false);
    expect(entersArea(c, [at(400, 200), at(275, 200), at(225, 200)], 1, G)).toBe(true);
  });

  it('der gezeichnete Umriss endet an der Wand', () => {
    const outline = circleOutline(fixedCircle(cloud, scene([], [wall])));
    const xs = outline.filter((_, i) => i % 2 === 0);
    expect(Math.max(...xs)).toBeCloseTo(250, 0);
    expect(Math.min(...xs)).toBeCloseTo(50, 0);
  });

  it('wandernde Wolke bleibt vor der Wand stehen', () => {
    const stop = stopAtWall(cloud, { x: 300, y: 200 }, scene([], [wall]));
    expect(stop.y).toBe(200);
    expect(stop.x).toBeGreaterThanOrEqual(200);
    expect(stop.x).toBeLessThanOrEqual(225);
    expect(stopAtWall(cloud, { x: 100, y: 200 }, scene([], [wall]))).toEqual({ x: 100, y: 200 });
  });
});

describe('Sichtsperre', () => {
  const fog = area({ obscures: true });
  const blocks = (a: SpellArea, from: ReturnType<typeof at>, to: ReturnType<typeof at>) =>
    obscuredBetween(obscurers(scene([a])), from, to, G);

  it('trennt hinein, hinaus und hindurch, nicht daneben oder darüber', () => {
    expect(blocks(fog, at(0, 200), at(200, 200))).toBe(true);
    expect(blocks(fog, at(200, 200), at(225, 200))).toBe(true);
    expect(blocks(fog, at(0, 200), at(400, 200))).toBe(true);
    expect(blocks(fog, at(0, 50), at(400, 50))).toBe(false);
    expect(blocks(fog, at(0, 200, 5), at(400, 200, 5))).toBe(false);
  });

  it('Ringwand: von außen nach innen gesperrt, im Innern frei', () => {
    const ring = area({ shape: 'ring', cells: 3, width: 0.5, obscures: true });
    expect(blocks(ring, at(0, 200), at(200, 200))).toBe(true);
    expect(blocks(ring, at(175, 200), at(250, 200))).toBe(false);
  });

  it('ohne Haken und verdeckt sperrt nichts', () => {
    expect(obscurers(scene([area()]))).toEqual([]);
    expect(obscurers(scene([{ ...fog, hidden: true }]))).toEqual([]);
  });

  it('Blindsicht hilft, Dunkelsicht und Wahre Sicht nicht', () => {
    const eye = (p: object) => ({
      sceneId: 's',
      light: 0,
      darkvision: 0,
      conditions: [],
      ...at(0, 200),
      ...p,
    });
    const target = eye({ x: 200 });
    const see = (p: object) => viewOf(scene([fog]), [], eye(p), target);
    expect(see({})).toBe('none');
    expect(see({ truesight: 20, darkvision: 20 })).toBe('none');
    expect(see({ blindsight: 20 })).toBe('clear');
  });
});

describe('Voreinstellungen', () => {
  it('Nebelwolke wächst je Grad; Feuerwand mit Hitzeseite und Ring', () => {
    const cloud = areaForSpell('2014', 'Nebelwolke (Grad 3)')!;
    expect(cloud.obscures).toBe(true);
    expect([areaPresetCells(cloud), areaPresetCells(cloud, 1), areaPresetCells(cloud, 3)]).toEqual([
      4, 4, 12,
    ]);
    expect(areaForSpell('2014', 'Wall of Fire')).toMatchObject({
      obscures: true,
      heat: 2,
      ring: 2,
    });
    expect(areaForSpell('2014', 'Sleet Storm')).toMatchObject({ obscures: true, difficult: true });
    expect(areaForSpell('2014', 'Stinkende Wolke')?.save?.ability).toBe('con');
  });

  it('Spieler sehen Hitzeseite und Sichtsperre, aber keine Werte', () => {
    const [a] = publicAreas([area({ obscures: true, heat: { side: 'left', cells: 2 } })]);
    expect(a).toMatchObject({ obscures: true, heat: { side: 'left', cells: 2 }, effect: null });
  });

  it('Tiere beschwören ist nur 2024 eine wandernde Fläche', () => {
    expect(areaForSpell('2014', 'Tiere beschwören')).toBeNull();
    expect(areaForSpell('2024', 'Tiere beschwören (Grad 4)')).toMatchObject({
      motion: { kind: 'step', cells: 6 },
      trigger: 'end',
      damage: { count: 3, sides: 10 },
    });
  });
});
