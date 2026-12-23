import { describe, expect, it } from 'vitest';
import {
  canHover,
  defaultFall,
  fallDamage,
  fallFrom,
  newRegionInput,
  publicRegion,
  staysAloft,
  type Region,
  type Scene,
  type Token,
} from '../src';

const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

const pit = (patch: Partial<Region> = {}): Region => ({
  ...newRegionInput(rect(100, 100, 300, 300), 'Loch'),
  id: 'r',
  effect: 'opening',
  fall: 2,
  ...patch,
});

const floor = (n: number, regions: Region[], patch: Partial<Scene> = {}): Scene =>
  ({
    id: `s${n}`,
    level: { building: 'b', floor: n },
    regions,
    mapWidth: 1000,
    mapHeight: 1000,
    gridSize: 70,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridDistance: 1.5,
    gridUnit: 'm',
    ...patch,
  }) as Scene;

const at = (patch: Partial<Token> = {}) =>
  ({ x: 200, y: 200, conditions: [], ...patch }) as unknown as Token;

describe('Sturzschaden', () => {
  it('1W6 je volle 3 m, höchstens 20W6', () => {
    expect([2.9, 3, 5.9, 6, 90].map(fallDamage)).toEqual([null, '1d6', '1d6', '2d6', '20d6']);
  });

  it('Voreinstellung ergibt in Metern wie in Fuß einen Würfel', () => {
    expect(defaultFall({ gridDistance: 1.5, gridUnit: 'm' })).toBe(2);
    expect(defaultFall({ gridDistance: 5, gridUnit: 'ft' })).toBe(2);
  });
});

describe('Sturzziel', () => {
  it('landet auf demselben Feld ein Stockwerk tiefer', () => {
    const top = floor(1, [pit()]);
    const low = floor(0, [], { gridSize: 140, mapWidth: 2000, mapHeight: 2000 });
    expect(fallFrom([top, low], top, at())).toMatchObject({
      scene: { id: 's0' },
      x: 400,
      y: 400,
      meters: 3,
      height: 3,
    });
  });

  it('fällt durch übereinanderliegende Öffnungen weiter, die Höhen zählen zusammen', () => {
    const floors = [floor(2, [pit()]), floor(1, [pit({ fall: 4 })]), floor(0, [])];
    expect(fallFrom(floors, floors[0]!, at())).toMatchObject({ scene: { id: 's0' }, meters: 9 });
  });

  it('zeigt die Höhe in der Einheit des oberen Stockwerks', () => {
    const feet = { gridDistance: 5, gridUnit: 'ft' };
    const floors = [floor(2, [pit()], feet), floor(1, [pit()]), floor(0, [])];
    expect(fallFrom(floors, floors[0]!, at())!.height).toBe(20);
  });

  it.each([
    ['fliegend', at({ conditions: ['flying'] }), pit()],
    ['in der Luft', at({ elevation: 2 }), pit()],
    ['daneben', at({ x: 500 }), pit()],
    ['geschlossene (verborgene) Öffnung', at(), pit({ visible: false })],
    ['Öffnung nur zum Hindurchsehen', at(), pit({ fall: undefined })],
  ])('kein Sturz: %s', (_name, t, region) => {
    const top = floor(1, [region]);
    expect(fallFrom([top, floor(0, [])], top, t)).toBeNull();
  });

  it('kein Sturz ohne Stockwerk darunter', () => {
    const top = floor(0, [pit()]);
    expect(fallFrom([top], top, at())).toBeNull();
  });
});

it('Spieler erfahren weder Fallhöhe noch Gruppenschalter', () => {
  const shown = publicRegion(pit({ group: true }));
  expect(shown).not.toHaveProperty('fall');
  expect(shown).not.toHaveProperty('group');
});

describe('Halt in der Luft', () => {
  const flyer = (conditions: Token['conditions'], hp: number | null = 10) => ({ conditions, hp });

  it('fliegt nur, wer sich rühren kann; Schweben hält länger', () => {
    expect(staysAloft(flyer(['flying']), false)).toBe(true);
    expect(staysAloft(flyer([]), true)).toBe(false);
    expect(staysAloft(flyer(['flying', 'prone']), false)).toBe(false);
    expect(staysAloft(flyer(['flying', 'prone']), true)).toBe(true);
    expect(staysAloft(flyer(['flying', 'dead']), true)).toBe(false);
    expect(staysAloft(flyer(['flying'], 0), true)).toBe(false);
  });

  it('erkennt Schweben am Bogen', () => {
    expect(canHover({ skills: 'Fliegen 15 m (schwebt)' })).toBe(true);
    expect(canHover({ skills: 'fly 50 ft (hover)' })).toBe(true);
    expect(canHover({ skills: 'Fliegen 15 m' })).toBe(false);
    expect(canHover(undefined)).toBe(false);
  });
});
