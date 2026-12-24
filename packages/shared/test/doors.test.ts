import { describe, expect, it } from 'vitest';
import {
  breakDoor,
  deedRoll,
  normalizeDoor,
  playerDoors,
  playerWalls,
  swingDoor,
  withDoorSettings,
} from '../src/doors';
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

  it('normalisiert: geheim und verschlossen sind zu, Fenster ohne Schloss', () => {
    expect(normalizeDoor({ ...base, open: true, kind: 'door', locked: false })).toEqual({
      ...base,
      open: true,
    });
    expect(normalizeDoor({ ...base, open: true, locked: true })).toEqual({ ...base, locked: true });
    expect(normalizeDoor({ ...base, open: true, kind: 'secret' }).open).toBe(false);
    expect(normalizeDoor({ ...base, open: true, kind: 'window', locked: true })).toEqual({
      ...base,
      open: true,
      kind: 'window',
    });
  });

  it('Öffnen schließt auf und deckt auf; Fenster bleiben Fenster', () => {
    expect(swingDoor({ ...base, kind: 'secret', locked: true }, true)).toEqual({
      ...base,
      open: true,
    });
    const pane: Door = { ...base, kind: 'window' };
    expect(swingDoor(pane, true)).toEqual({ ...pane, open: true });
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

  it('nach dem Rütteln: Schloss und Wege ohne SG; Fenster zeigen es gleich', () => {
    const shut: Door = { ...base, locked: true, pickDc: 12, forceDc: 20, known: true };
    const pane: Door = { ...base, kind: 'window', forceDc: 8 };
    expect(playerDoors([shut, pane, { ...pane, opens: true }])).toEqual([
      { ...base, locked: true, ways: ['pick', 'force'] },
      { ...base, kind: 'window', ways: ['force'] },
      { ...base, kind: 'window', opens: true },
    ]);
  });
});

describe('Zustand und Einstellungen', () => {
  it('neu verschlossen vergisst Rütteln und Bruch', () => {
    const broken = breakDoor({ ...base, locked: true, known: true, forceDc: 10 });
    expect(broken).toEqual({ ...base, open: true, broken: true, forceDc: 10 });
    expect(normalizeDoor({ ...broken, locked: true })).toEqual({
      ...base,
      locked: true,
      forceDc: 10,
    });
  });

  it('null löscht den SG, Fehlendes bleibt', () => {
    const d: Door = { ...base, locked: true, pickDc: 12, forceDc: 20 };
    expect(withDoorSettings(d, { pickDc: null })).toEqual({ ...base, locked: true, forceDc: 20 });
  });
});

describe('Wurf an der Tür', () => {
  const sheet = (templateId: string, values: Record<string, string | number>) => ({
    templateId,
    values,
    items: [],
  });
  it('Übungsbonus nur mit Diebeswerkzeug und nur am Schloss', () => {
    const rogue = sheet('dnd5e', { dex: 14, str: 8, prof: 3, skills: "Thieves' Tools" });
    expect(deedRoll('2014', rogue, 'pick').expression).toBe('d20+2+3');
    expect(deedRoll('2014', rogue, 'force').expression).toBe('d20-1');
    expect(deedRoll('2014', sheet('dnd5e', { dex: 14, prof: 3 }), 'pick').expression).toBe('d20+2');
  });
  it('ohne Bogen oder passendes Feld: bloßer W20', () => {
    expect(deedRoll('2014', null, 'force', 'advantage').expression).toBe('2d20kh1');
    expect(deedRoll('2014', sheet('free', {}), 'search').expression).toBe('d20');
  });
});
