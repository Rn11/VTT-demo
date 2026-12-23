import { describe, expect, it } from 'vitest';
import {
  groundBelow,
  newRegionInput,
  plateTargets,
  publicRegion,
  searchableLoot,
  standsOnLedge,
  DEFAULT_TRAP,
  newLootInput,
  type LootPile,
  type Region,
} from '../src';

const square = (x: number, patch: Partial<Region>): Region => ({
  ...newRegionInput([x, 0, x + 100, 0, x + 100, 100, x, 100], 'Mauer'),
  ...{ id: `r${x}`, effect: 'ledge', top: 3, ...patch },
});
const at = { x: 50, y: 50 };

describe('Erhöhungen', () => {
  it('darauf steht nur, wer die passende Höhe hat', () => {
    const scene = { regions: [square(0, {})] };
    expect(standsOnLedge(scene, at, { elevation: 3 })).toBe(true);
    expect(standsOnLedge(scene, at, {})).toBe(false);
    expect(standsOnLedge(scene, { x: 150, y: 50 }, { elevation: 3 })).toBe(false);
    expect(standsOnLedge({ regions: [square(0, { off: true })] }, at, { elevation: 3 })).toBe(
      false,
    );
  });

  it('landet auf der höchsten Erhöhung unter der Ausgangshöhe', () => {
    const scene = { regions: [square(0, { top: 2 }), square(0, { top: 5 })] };
    expect([1, 3, 6].map((h) => groundBelow(scene, at, h))).toEqual([0, 2, 5]);
  });
});

it('Druckplatte schaltet nie sich selbst, Spieler erfahren kein Ziel', () => {
  const lever = [
    { kind: 'region' as const, id: 'r0' },
    { kind: 'region' as const, id: 'r200' },
    { kind: 'door' as const, id: 'fort' },
  ];
  const plate = square(0, { effect: 'plate', lever, once: true });
  const scene = { doors: [], lights: [], regions: [plate, square(200, {})] };
  expect(plateTargets(scene, plate)).toEqual([lever[1]]);
  expect(publicRegion(plate)).not.toHaveProperty('lever');
  expect(publicRegion(plate)).not.toHaveProperty('once');
});

it('Suchen findet Truhenfallen in Reichweite, nicht durch Wände und nicht doppelt', () => {
  const pile: LootPile = {
    ...{ ...newLootInput(150, 50), id: 'a', rev: 0, items: [], state: 'closed' },
    trap: DEFAULT_TRAP,
  };
  const token = { ...at, size: 1, elevation: 0 };
  expect(searchableLoot([pile], token, 100, [])).toEqual([{ id: 'a', dc: 13 }]);
  expect(searchableLoot([pile], token, 100, [[100, 0, 100, 100]])).toEqual([]);
  expect(searchableLoot([{ ...pile, x: 900 }], token, 100, [])).toEqual([]);
  expect(searchableLoot([{ ...pile, found: true }], token, 100, [])).toEqual([]);
  expect(searchableLoot([{ ...pile, state: 'open' }], token, 100, [])).toEqual([]);
});
