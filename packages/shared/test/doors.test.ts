import { describe, expect, it } from 'vitest';
import { normalizeDoor, playerDoors, playerWalls, swingDoor } from '../src/doors';
import { blockingWalls, movementWalls, type Door, type Wall } from '../src/walls';

const base: Door = { id: 'a', x1: 50, y1: 0, x2: 50, y2: 40, open: false };
const line: Wall = [50, 0, 50, 40];

describe('Türarten', () => {
  it('Fenster lassen Sicht durch, aber keine Bewegung', () => {
    const doors: Door[] = [{ ...base, kind: 'window' }];
    expect(blockingWalls([], doors)).toEqual([]);
    expect(movementWalls([], doors)).toEqual([line]);
  });

  it('Geheimtüren und verschlossene Türen halten beides auf, offene nichts', () => {
    for (const d of [
      { ...base, kind: 'secret' as const },
      { ...base, locked: true },
    ]) {
      expect(blockingWalls([], [d])).toEqual([line]);
      expect(movementWalls([], [d])).toEqual([line]);
    }
    expect(movementWalls([], [{ ...base, open: true }])).toEqual([]);
  });

  it('normalisiert: geheim, verschlossen und Fenster sind zu, Fenster ohne Schloss', () => {
    expect(normalizeDoor({ ...base, open: true, kind: 'door', locked: false })).toEqual({
      ...base,
      open: true,
    });
    expect(normalizeDoor({ ...base, open: true, locked: true })).toEqual({ ...base, locked: true });
    expect(normalizeDoor({ ...base, open: true, kind: 'secret' }).open).toBe(false);
    expect(normalizeDoor({ ...base, open: true, kind: 'window', locked: true })).toEqual({
      ...base,
      kind: 'window',
    });
  });

  it('Öffnen schließt auf und deckt auf; Fenster bleiben zu', () => {
    expect(swingDoor({ ...base, kind: 'secret', locked: true }, true)).toEqual({
      ...base,
      open: true,
    });
    const pane: Door = { ...base, kind: 'window' };
    expect(swingDoor(pane, true)).toBe(pane);
  });
});

describe('Türen für Spieler', () => {
  const doors: Door[] = [
    { ...base, id: 's', kind: 'secret', locked: true },
    { ...base, id: 'l', x1: 90, x2: 90, locked: true },
  ];
  it('Geheimtür steht sortiert zwischen den Wänden, Schloss fehlt', () => {
    const walls: Wall[] = [
      [90, 0, 200, 0],
      [0, 0, 50, 0],
    ];
    expect(playerWalls(walls, doors)).toEqual([[0, 0, 50, 0], line, [90, 0, 200, 0]]);
    expect(playerDoors(doors)).toEqual([{ ...base, id: 'l', x1: 90, x2: 90 }]);
  });
});
