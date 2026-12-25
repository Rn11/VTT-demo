import { describe, expect, it } from 'vitest';
import {
  cellsBetween,
  gapBetween,
  isRevealed,
  layoutZones,
  needsMap,
  playerZones,
  zoneFog,
  zoneNear,
  zoneOf,
  zoneSpot,
  type ZoneInput,
} from '../src';

let n = 0;
const newId = () => `neu${++n}`;
const input = (...list: [string, ZoneInput['gap'], true?][]): ZoneInput[] =>
  list.map(([id, gap, hidden]) => ({ id, name: id, gap, ...(hidden ? { hidden } : {}) }));
const body = (at: { x: number; y: number }) => ({ ...at, size: 1 });

describe('Gruppen einer Szene ohne Karte', () => {
  it('Stufen ergeben 1,5 m, 9 m und 18 m, in der Gruppe steht man nebeneinander', () => {
    const zones = layoutZones(
      input(['a', 'far'], ['b', 'beside'], ['c', 'near'], ['d', 'far']),
      newId,
    );
    const cells = (i: number, j: number) =>
      cellsBetween(body(zoneSpot(zones[i]!)), body(zoneSpot(zones[j]!)), 50);
    expect([cells(0, 0), cells(0, 1), cells(1, 2), cells(2, 3)]).toEqual([1, 1, 6, 12]);
    expect(gapBetween(zones[0]!.at, zones[1]!.at)).toBe('beside');
    expect(gapBetween(zones[0]!.at, zones[2]!.at)).toBe('far');
    expect(gapBetween(zones[1]!.at, zones[2]!.at)).toBe('near');
  });

  it('vergibt fehlende und doppelte IDs neu', () => {
    const zones = layoutZones(
      [...input(['a', 'near'], ['a', 'near']), { name: 'x', gap: 'near' }],
      newId,
    );
    expect(zones[0]!.id).toBe('a');
    expect(new Set(zones.map((z) => z.id)).size).toBe(3);
  });

  it('findet die nächste Gruppe, für Spieler nur an genauer Stelle', () => {
    const zones = layoutZones(input(['a', 'near'], ['b', 'near']), newId);
    expect(zoneNear(zones, -500)?.id).toBe('a');
    expect(zoneNear(zones, 5000)?.id).toBe('b');
    expect(zoneOf(zones, zoneSpot(zones[1]!))?.id).toBe('b');
    expect(zoneOf([zones[0]!], zoneSpot(zones[1]!))).toBeUndefined();
  });

  it('verborgene Gruppen liegen samt ihrer Umgebung im Nebel und fehlen bei Spielern', () => {
    const zones = layoutZones(input(['a', 'near'], ['b', 'near', true], ['c', 'beside']), newId);
    const fog = zoneFog(zones);
    const seen = (x: number) => isRevealed(fog, x, 100);
    const [a, b, c] = zones.map((z) => zoneSpot(z).x) as [number, number, number];
    expect([seen(a), seen(b), seen(b - 100), seen(c)]).toEqual([true, false, false, true]);
    expect(playerZones(zones)).toEqual([
      { id: 'a', name: 'a', at: zones[0]!.at },
      { id: 'c', name: 'c', at: zones[2]!.at },
    ]);
    expect(zoneFog(layoutZones(input(['a', 'near']), newId)).enabled).toBe(false);
  });

  it('kennt Aktionen, die eine Karte brauchen', () => {
    expect(['walls.update', 'drawing.create', 'map.ping'].every(needsMap)).toBe(true);
    expect(['token.move', 'token.create', 'scene.update', 'encounter.place'].some(needsMap)).toBe(
      false,
    );
  });
});
