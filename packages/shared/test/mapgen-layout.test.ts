import { describe, expect, it } from 'vitest';
import {
  emptyLayout,
  layoutDoorSegments,
  layoutWalls,
  mapLayoutSchema,
  resizeLayout,
  tileAt,
} from '../src/mapgen/layout';
import {
  addProp,
  floodFill,
  paint,
  propAt,
  removeProp,
  room,
  toggleDoor,
} from '../src/mapgen/edit';

describe('Bauplan', () => {
  it('Raum auf Fels erzeugt vier lange Wände', () => {
    const l = room(emptyLayout(10, 8), 1, 1, 6, 5, 'stone');
    expect(tileAt(l, 3, 3)).toBe('stone');
    expect(tileAt(l, 1, 1)).toBe('wall');
    // Innenfläche 2..5 × 2..4 → je Seite eine Wandstrecke
    expect(layoutWalls(l)).toEqual([
      [140, 140, 420, 140],
      [140, 350, 420, 350],
      [140, 140, 140, 350],
      [420, 140, 420, 350],
    ]);
    expect(mapLayoutSchema.safeParse(l).success).toBe(true);
  });

  it('Nachbarräume verbinden sich über offene Randfelder', () => {
    let l = room(emptyLayout(12, 6), 0, 0, 5, 5, 'stone');
    l = paint(l, 5, 2, 'stone');
    l = room(l, 5, 0, 10, 5, 'wood');
    expect(tileAt(l, 5, 2)).toBe('stone');
    expect(tileAt(l, 5, 1)).toBe('wall');
  });

  it('Tür im Durchgang: quer zur Öffnung, als Strecke mitten durchs Feld', () => {
    let l = room(emptyLayout(10, 8), 1, 1, 6, 5, 'stone');
    l = toggleDoor(l, 3, 1);
    expect(tileAt(l, 3, 1)).toBe('stone');
    expect(l.doors).toEqual([{ x: 3, y: 1, d: 'h' }]);
    expect(layoutDoorSegments(l)).toEqual([[210, 105, 280, 105]]);
    expect(toggleDoor(l, 3, 1).doors).toEqual([]);
    // Übermalen mit Fels entfernt die Tür.
    expect(paint(l, 3, 1, 'rock').doors).toEqual([]);
  });

  it('Füllen ersetzt nur die zusammenhängende Fläche', () => {
    const l = floodFill(room(emptyLayout(10, 8), 1, 1, 6, 5, 'stone'), 3, 3, 'wood');
    expect(tileAt(l, 2, 2)).toBe('wood');
    expect(tileAt(l, 0, 0)).toBe('rock');
  });

  it('Objekte setzen, finden, entfernen; Größe ändern schneidet ab', () => {
    let l = addProp(emptyLayout(8, 8, 'grass'), 'tree', 2.5, 2.5, 1);
    expect(propAt(l, 2.7, 2.4)).toBe(0);
    expect(propAt(l, 5, 5)).toBe(-1);
    l = resizeLayout(l, 4, 4, 'grass');
    expect(l.tiles).toHaveLength(16);
    expect(l.props).toHaveLength(1);
    expect(removeProp(l, 0).props).toEqual([]);
  });

  it('Schema lehnt falsche Länge und fremde Zeichen ab', () => {
    const l = emptyLayout(5, 5);
    expect(mapLayoutSchema.safeParse({ ...l, tiles: 'x' }).success).toBe(false);
    expect(mapLayoutSchema.safeParse({ ...l, tiles: '<'.repeat(25) }).success).toBe(false);
  });
});
