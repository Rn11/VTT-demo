import { describe, expect, it } from 'vitest';
import type { SpellArea } from '@vtt/shared';
import { AreaPlacer, movedArea } from '../src/components/map/AreaPlacer';
import type { AreaDraft } from '../src/lib/store';

const grid = {
  gridSize: 50,
  gridVisible: true,
  gridType: 'square',
  gridOffsetX: 0,
  gridOffsetY: 0,
} as const;
const draft = (p: Partial<AreaDraft>): AreaDraft => ({
  type: 'area.cast',
  label: 'Feuerwand',
  as: 'c',
  cells: 4,
  affects: 'all',
  effect: null,
  rounds: 10,
  ...p,
});

describe('Zauberfläche setzen', () => {
  it('Kreis und Würfel: ein Klick, Würfel rastet auf ganze Felder ein', () => {
    const placer = new AreaPlacer();
    expect(placer.down({ x: 113, y: 88 }, draft({}), grid)).toEqual({ at: { x: 113, y: 88 } });
    expect(placer.down({ x: 113, y: 88 }, draft({ shape: 'cube' }), grid)).toEqual({
      at: { x: 100, y: 100 },
    });
  });

  it('Linie: vom Anfang in die Richtung ziehen', () => {
    const placer = new AreaPlacer();
    const wall = draft({ shape: 'line' });
    expect(placer.down({ x: 110, y: 110 }, wall, grid)).toBeNull();
    placer.move({ x: 125, y: 300 });
    expect(placer.up(wall, grid)).toEqual({ at: { x: 125, y: 125 }, angle: 90 });
  });

  it('Klick in die Feldecke wirkt noch nicht, obwohl der Anfang zur Feldmitte einrastet', () => {
    const placer = new AreaPlacer();
    const wall = draft({ shape: 'line' });
    placer.down({ x: 103, y: 103 }, wall, grid);
    expect(placer.up(wall, grid)).toBeNull();
  });

  it('Kegel: zwei Klicks; Loslassen am Anfang wirkt noch nicht', () => {
    const placer = new AreaPlacer();
    const cone = draft({ shape: 'cone' });
    placer.down({ x: 100, y: 100 }, cone, grid);
    expect(placer.up(cone, grid)).toBeNull();
    placer.move({ x: 0, y: 100 });
    expect(placer.preview(cone, grid)).toMatchObject({ x: 100, y: 100, angle: 180 });
    placer.down({ x: 0, y: 100 }, cone, grid);
    expect(placer.up(cone, grid)).toEqual({ at: { x: 100, y: 100 }, angle: 180 });
    placer.reset();
    expect(placer.up(cone, grid)).toBeNull();
  });
});

describe('Zauberfläche versetzen', () => {
  const area = {
    id: 'a',
    shape: 'line',
    angle: 90,
    x: 25,
    y: 25,
    cells: 4,
    motion: { kind: 'action', cells: 2 },
  } as SpellArea;

  it('Linie rastet ein und behält ihre Richtung', () => {
    const { area: moved, ok } = movedArea(area, { x: 110, y: 40 }, grid, false);
    expect(moved).toMatchObject({ x: 125, y: 25, angle: 90 });
    expect(ok).toBe(true);
  });

  it('außer Reichweite nur für die SL', () => {
    expect(movedArea(area, { x: 500, y: 25 }, grid, false).ok).toBe(false);
    expect(movedArea(area, { x: 500, y: 25 }, grid, true).ok).toBe(true);
  });
});
