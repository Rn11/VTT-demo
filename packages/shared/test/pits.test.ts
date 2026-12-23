import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PIT,
  DEFAULT_TRAP,
  newRegionInput,
  pitOnPath,
  playerLoot,
  playerRegions,
  searchableRegions,
  standsAt,
  type LootPile,
  type Region,
} from '../src';

const G = 50;
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const pit = (over: Partial<Region> = {}): Region => ({
  ...newRegionInput(rect(100, 0, 150, 50), 'Grube'),
  id: 'pit',
  effect: 'opening',
  visible: false,
  fall: 2,
  pit: DEFAULT_PIT,
  ...over,
});
const trap = (over: Partial<Region> = {}): Region => ({
  ...newRegionInput(rect(100, 0, 150, 50), 'Pfeile'),
  id: 'trap',
  effect: 'trap',
  visible: false,
  trap: DEFAULT_TRAP,
  ...over,
});
const at = (x: number) => ({ x, y: 25, size: 1 });

describe('Fallgrube auf dem Weg', () => {
  const across = [at(25), at(225)];

  it('bricht auch im Vorbeigehen; der Weg endet davor', () => {
    const hit = pitOnPath([pit()], across, G)!;
    expect(hit.region.id).toBe('pit');
    expect(hit.walked.at(-1)!.x).toBeLessThan(100);
    expect(hit.inside.x).toBeGreaterThanOrEqual(100);
  });

  it('offen, ohne Fallgrube oder schon darüber: nichts', () => {
    expect(pitOnPath([pit({ visible: true })], across, G)).toBeNull();
    expect(pitOnPath([pit({ pit: undefined })], across, G)).toBeNull();
    expect(pitOnPath([pit()], [at(125), at(225)], G)).toBeNull();
    expect(pitOnPath([pit()], [at(25), at(75)], G)).toBeNull();
  });
});

describe('Suchen und Entschärfen', () => {
  it('findet nur Verborgenes mit SG, scharf, in Reichweite und nicht hinter einer Wand', () => {
    const find = (r: Region, x = 25, walls: [number, number, number, number][] = []) =>
      searchableRegions([r], at(x), G, walls).map((f) => f.dc);
    expect(find(trap())).toEqual([13]);
    expect(find(pit())).toEqual([13]);
    expect(find(trap({ visible: true }))).toEqual([]);
    expect(find(trap({ trap: { ...DEFAULT_TRAP, armed: false } }))).toEqual([]);
    expect(find(trap({ trap: { ...DEFAULT_TRAP, findDc: undefined } }))).toEqual([]);
    expect(find(trap(), 400)).toEqual([]);
    expect(find(trap(), 25, [[60, -200, 60, 200]])).toEqual([]);
    // Wand genau am Rand der Falle (Gang) stört nicht.
    expect(find(trap(), 125, [[100, 0, 150, 0]])).toEqual([13]);
  });

  it('zum Entschärfen muss man daneben stehen', () => {
    expect(standsAt(trap(), at(75), G, [])).toBe(true);
    expect(standsAt(trap(), at(275), G, [])).toBe(false);
  });
});

describe('Was Spieler erfahren', () => {
  it('Verborgenes gar nicht, Gefundenes ohne Werte', () => {
    expect(playerRegions([trap(), pit()])).toEqual([]);
    const [seenTrap, seenPit] = playerRegions([trap({ visible: true }), pit({ visible: true })]);
    expect(seenTrap).toMatchObject({ trap: null, disarm: true });
    for (const key of ['pit', 'fall', 'disarm']) expect(seenPit).not.toHaveProperty(key);
  });

  it('entschärfbar nur, solange scharf und erlaubt', () => {
    const seen = (over: object) =>
      playerRegions([trap({ visible: true, trap: { ...DEFAULT_TRAP, ...over } })])[0];
    expect(seen({ armed: false })).not.toHaveProperty('disarm');
    expect(seen({ disarmDc: undefined })).not.toHaveProperty('disarm');
  });

  it('Truhe: Versuche ja, SG nie, Versuche nur solange verschlossen', () => {
    const pile: LootPile = {
      ...{ id: 'l', x: 0, y: 0, title: 'Truhe', icon: 'chest', state: 'closed' },
      ...{ coins: 5, items: [], rev: 3, pickDc: 15 },
    };
    const [closed] = playerLoot([pile]);
    expect(closed).toMatchObject({ ways: ['pick'], coins: 0 });
    expect(closed).not.toHaveProperty('pickDc');
    const [open] = playerLoot([{ ...pile, state: 'open', forceDc: 9 }]);
    for (const key of ['ways', 'pickDc', 'forceDc']) expect(open).not.toHaveProperty(key);
    expect(playerLoot([{ ...pile, state: 'hidden' }])).toEqual([]);
  });
});
