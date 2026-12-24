import { describe, expect, it } from 'vitest';
import {
  areaAffects,
  areaCircle,
  areaForSpell,
  driftFrom,
  inMoveRange,
  areaPresetDamage,
  areaTerrain,
  circleAtHeight,
  circleRevealed,
  difficultExtra,
  entersArea,
  insideArea,
  publicAreas,
  type Fog,
  type PlacedArea,
  type SpellArea,
} from '../src';

const area = (p: Partial<SpellArea> = {}): SpellArea => ({
  id: 'a',
  name: 'Netz',
  x: 200,
  y: 200,
  cells: 2,
  color: '#ffffff',
  affects: 'all',
  side: 'party',
  difficult: false,
  protect: false,
  effect: { ability: 'dex', dc: 14, half: false },
  rounds: 10,
  authorId: 'gm',
  caster: 'npc',
  castId: 'm1',
  hidden: false,
  ...p,
});
const placed = (p: Partial<SpellArea>, carrierId: string | null = null): PlacedArea => ({
  area: area(p),
  circle: { x: 200, y: 200, r: 100 },
  elevation: 0,
  carrierId,
});

describe('Zauberflächen', () => {
  it('erkennt Zauber am Namen (de/en, mit Grad) und skaliert den Schaden', () => {
    const guardians = areaForSpell('2014', 'Geistige Wächter (Grad 5)')!;
    expect(guardians.aura).toBe(true);
    expect(areaForSpell('2014', 'Cloudkill')?.aura).toBe(false);
    expect(areaForSpell('2014', 'Feuerball')).toBeNull();
    expect(areaPresetDamage(guardians, 5)).toBe('5d8');
    expect(areaPresetDamage(guardians)).toBe('3d8');
  });

  it('misst Auren ab dem Rand der Figur und zählt große Figuren ab dem Randfeld', () => {
    const c = areaCircle(area(), 50, { x: 10, y: 20, size: 1 });
    expect(c).toEqual({ x: 10, y: 20, r: 125 });
    const fixed = areaCircle(area(), 50);
    expect(fixed).toEqual({ x: 200, y: 200, r: 100 });
    expect(insideArea(fixed, { x: 325, y: 200 }, 1, 50)).toBe(false);
    expect(insideArea(fixed, { x: 325, y: 200 }, 2, 50)).toBe(true);
  });

  it('eckige Flächen treffen je Feld: Linie, Würfel, Kegel', () => {
    const hit = (p: Partial<SpellArea>, x: number, y: number, size = 1) =>
      insideArea(areaCircle(area(p), 50), { x, y }, size, 50);
    // Linie über 4 Felder nach rechts, erstes Feld bei 200/200.
    const line = { shape: 'line', cells: 4, width: 1, angle: 0 } as const;
    expect([150, 200, 350, 400].map((x) => hit(line, x, 200))).toEqual([false, true, true, false]);
    expect(hit(line, 250, 250)).toBe(false);
    expect(hit(line, 275, 225, 2)).toBe(true);
    // Breite 2 trifft genau zwei Reihen.
    const wide = { ...line, width: 2 };
    expect([150, 200, 250, 300].map((y) => hit(wide, 250, y))).toEqual([false, true, true, false]);
    // Würfel 2×2 um 200/200: die vier Felder ringsum, nicht das nächste.
    const cube = { shape: 'cube', cells: 2 } as const;
    expect(hit(cube, 175, 225)).toBe(true);
    expect(hit(cube, 275, 225)).toBe(false);
    // Kegel nach unten.
    const cone = { shape: 'cone', cells: 4, angle: 90 } as const;
    expect(hit(cone, 200, 350)).toBe(true);
    expect(hit(cone, 250, 225)).toBe(false);
    expect(hit(cone, 200, 150)).toBe(false);
  });

  it('eckige Flächen: Durchqueren, Höhe und Nebel', () => {
    const wall = area({ shape: 'line', cells: 4, width: 1, angle: 0 });
    const c = areaCircle(wall, 50);
    const enters = (...path: [number, number][]) =>
      entersArea(
        c,
        path.map(([x, y]) => ({ x, y })),
        1,
        50,
      );
    expect(enters([250, 0], [250, 400])).toBe(true);
    expect(enters([500, 0], [500, 400])).toBe(false);
    expect(enters([200, 200], [250, 400])).toBe(false);
    const p: PlacedArea = { area: wall, circle: c, elevation: 0, carrierId: null };
    expect(circleAtHeight(p, { elevation: 3 }, 50)).toBe(c);
    expect(circleAtHeight(p, { elevation: 4 }, 50)).toBeNull();
    const fog = (x: number): Fog => ({
      enabled: true,
      shapes: [{ op: 'reveal', points: [x, 180, x + 20, 180, x + 20, 220, x, 220] }],
    });
    expect(circleRevealed(fog(340), c, 50)).toBe(true);
    expect(circleRevealed(fog(400), c, 50)).toBe(false);
  });

  it('Feuerwand ist eine Linie, Netz ein Würfel', () => {
    expect(areaForSpell('2014', 'Feuerwand (Grad 5)')).toMatchObject({ shape: 'line', cells: 12 });
    expect(areaForSpell('2014', 'Web')).toMatchObject({ shape: 'cube', cells: 4 });
    expect(areaForSpell('2014', 'Windwand')?.onceOnly).toBe(true);
  });

  it('Betreten: von außen hinein oder hindurch, nicht beim Bewegen darin', () => {
    const c = { x: 200, y: 200, r: 50 };
    const enters = (...path: [number, number][]) =>
      entersArea(
        c,
        path.map(([x, y]) => ({ x, y })),
        1,
        50,
      );
    expect(enters([0, 200], [200, 200])).toBe(true);
    expect(enters([0, 200], [400, 200])).toBe(true);
    expect(enters([0, 0], [400, 0])).toBe(false);
    expect(enters([200, 200], [400, 200])).toBe(false);
  });

  it('trifft Gegner bzw. Verbündete; der Träger bleibt verschont, außer beim Schutz', () => {
    const foes = placed({ affects: 'foes' }, 'me');
    expect(areaAffects(foes, 'orc', 'gm')).toBe(true);
    expect(areaAffects(foes, 'bob', 'party')).toBe(false);
    expect(areaAffects(placed({ affects: 'all' }, 'me'), 'me', 'party')).toBe(false);
    expect(areaAffects(placed({ affects: 'allies', protect: true }, 'me'), 'me', 'party')).toBe(
      true,
    );
  });

  it('ist für Betroffene schwieriges Gelände', () => {
    const path = [
      { x: 150, y: 200 },
      { x: 250, y: 200 },
    ];
    const web = placed({ affects: 'foes', difficult: true });
    expect(difficultExtra(areaTerrain([web], 'orc', 'gm'), path, 50, 3)).toBe(3);
    expect(difficultExtra(areaTerrain([web], 'bob', 'party'), path, 50, 3)).toBe(0);
  });

  it('Spieler sehen keine Werte, keinen NSC-Wirker und keine verdeckten Flächen', () => {
    const list = publicAreas([
      area(),
      area({ id: 'h', hidden: true }),
      area({ id: 'p', authorId: 'p1', caster: 'ada' }),
    ]);
    expect(list.map((a) => [a.id, a.caster, a.effect, a.castId])).toEqual([
      ['a', null, null, ''],
      ['p', 'ada', null, ''],
    ]);
  });
});

describe('Flächen versetzen und wandern', () => {
  const grid = { gridSize: 50, gridType: 'square', gridOffsetX: 0, gridOffsetY: 0 } as const;

  it('Reichweite zählt wie das Lineal: Diagonale wie ein gerades Feld', () => {
    const beam = { x: 0, y: 0, motion: { kind: 'action', cells: 2 } } as const;
    expect(inMoveRange(beam, { x: 100, y: 100 }, grid)).toBe(true);
    expect(inMoveRange(beam, { x: 150, y: 0 }, grid)).toBe(false);
    expect(inMoveRange({ x: 0, y: 0 }, { x: 0, y: 0 }, grid)).toBe(false);
  });

  it('wandert vom Wirker weg; genau über ihm bleibt die Fläche liegen', () => {
    const cloud = { x: 300, y: 400, cells: 4 };
    expect(driftFrom(cloud, { x: 0, y: 0 }, 2, 50)).toEqual({ x: 360, y: 480 });
    expect(driftFrom(cloud, { x: 300, y: 400 }, 2, 50)).toEqual({ x: 300, y: 400 });
  });

  it('Voreinstellungen: Mondstrahl per Aktion, Wolke wandert, Feuerwand am Zugende', () => {
    expect(areaForSpell('2014', 'Mondstrahl')?.motion).toEqual({ kind: 'action', cells: 12 });
    expect(areaForSpell('2014', 'Wolke des Todes')?.motion).toEqual({ kind: 'drift', cells: 2 });
    expect(areaForSpell('2014', 'Feuerwand')?.trigger).toBe('end');
  });
});
