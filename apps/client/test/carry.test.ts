import { describe, expect, it } from 'vitest';
import type { Scene, Token } from '@vtt/shared';
import { carriedPath, carriedWith, rideOptions, topCarrier } from '../src/lib/carry';
import { menuActions } from '../src/lib/mapMenu';
import { moveBudget } from '../src/lib/movement';
import type { GameState } from '../src/lib/store';

const tok = (id: string, over: Partial<Token> = {}) =>
  ({
    id,
    sceneId: 's',
    name: id,
    x: 50,
    y: 50,
    size: 1,
    hidden: false,
    locked: false,
    ownerPlayerId: null,
    characterId: null,
    hp: null,
    conditions: [],
    ...over,
  }) as Token;

const state = (role: 'gm' | 'player', list: Token[], over: object = {}) =>
  ({
    me: { role, playerId: role === 'gm' ? null : 'p', name: 'x' },
    adventure: { paused: false },
    scenes: { s: { gridSize: 100 } as Scene },
    tokens: Object.fromEntries(list.map((t) => [t.id, t])),
    characters: {},
    ...over,
  }) as unknown as GameState;

const ada = tok('ada', { ownerPlayerId: 'p' });
const horse = tok('horse', { x: 200, y: 100, size: 2, rideable: true });

describe('Kartenmenü: Reiten und Tragen', () => {
  it('Spieler: einzige eigene Figur steigt auf, auch ohne Auswahl', () => {
    expect(rideOptions(state('player', [ada, horse]), 'horse', []).mount).toEqual(['ada']);
  });

  it('Spieler: nicht aus der Ferne, nicht auf NSC, nicht bei angehaltenem Spiel', () => {
    const none = { mount: [], carryOn: null, dismount: [] };
    const far = { ...horse, x: 900 };
    expect(rideOptions(state('player', [ada, far]), 'horse', [])).toEqual(none);
    const npc = { ...horse, rideable: false };
    expect(rideOptions(state('player', [ada, npc]), 'horse', [])).toEqual(none);
    const paused = state('player', [ada, horse], { adventure: { paused: true } });
    expect(rideOptions(paused, 'horse', [])).toEqual(none);
  });

  it('Spieler: hebt bewusstlose Mitspieler auf, steigt nicht auf sie', () => {
    const bo = tok('bo', { x: 150, ownerPlayerId: 'q', conditions: ['unconscious'] });
    expect(rideOptions(state('player', [ada, bo]), 'bo', [])).toEqual({
      mount: [],
      carryOn: 'ada',
      dismount: [],
    });
  });

  it('SL: Auswahl aufsitzen lassen; am Träger steigen alle ab', () => {
    const gm = state('gm', [ada, horse]);
    const ride = rideOptions(gm, 'horse', ['ada']);
    expect(ride.mount).toEqual(['ada']);
    const base = {
      tokenId: 'horse',
      before: ['ada'],
      isGm: true,
      hasCopied: false,
      mayPing: false,
      hasConditions: false,
      allHidden: false,
    };
    expect(menuActions({ ...base, ride })).toContain('putOn');
    const mounted = state('gm', [{ ...ada, carrier: 'horse' }, horse]);
    expect(rideOptions(mounted, 'horse', [])).toMatchObject({ mount: [], dismount: ['ada'] });
    expect(rideOptions(mounted, 'ada', []).dismount).toEqual(['ada']);
  });
});

describe('Mitziehen', () => {
  const boat = tok('boat', { x: 500, y: 500, size: 5 });
  const list = [{ ...ada, x: 210, carrier: 'horse' }, { ...horse, carrier: 'boat' }, boat];
  const tokens = Object.fromEntries(list.map((t) => [t.id, t]));

  it('findet den obersten Träger, auch bei einem Kreis', () => {
    expect(topCarrier(tokens, tokens.ada!)?.id).toBe('boat');
    const loop = { a: tok('a', { carrier: 'b' }), b: tok('b', { carrier: 'a' }) };
    expect(topCarrier(loop, loop.a)?.id).toBe('b');
  });

  it('nimmt Getragene genau einmal mit', () => {
    expect(carriedWith(tokens, tokens.horse!, ['horse'])).toEqual([{ id: 'ada', ox: 10, oy: -50 }]);
    expect(carriedWith(tokens, boat, ['boat', 'ada']).map((m) => m.id)).toEqual(['horse']);
  });

  it('Getragene laufen den Weg des Trägers mit Versatz ab', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const end = { x: 100, y: 100 };
    expect(carriedPath({ x: 110, y: 100 }, { x: 10, y: 0 }, path, end)).toEqual([
      { x: 10, y: 0 },
      { x: 110, y: 0 },
      { x: 110, y: 100 },
    ]);
    expect(carriedPath({ x: 110, y: 100 }, { x: 110, y: 100 }, path, end)).toBeNull();
    expect(carriedPath({ x: 110, y: 100 }, { x: 10, y: 0 }, undefined, end)).toBeNull();
  });
});

it('Restbewegung: eigene Rate und die des Reittiers getrennt', () => {
  const s = state(
    'gm',
    [
      { ...ada, carrier: 'horse', characterId: 'c1' },
      { ...horse, characterId: 'c2' },
    ],
    {
      characters: { c1: { values: { speed: 9 } }, c2: { values: { speed: 18 } } },
      combat: { combatants: [] },
    },
  );
  const c = {
    id: 'x',
    name: 'Ada',
    tokenId: 'ada',
    characterId: null,
    initiative: 1,
    hidden: false,
    effects: [],
    moved: 4.5,
    rode: 6,
  };
  expect(moveBudget(s, c)).toMatchObject({
    moved: 4.5,
    limit: 9,
    riding: true,
    rode: 6,
    rideLimit: 18,
  });
});

it('Restbewegung: Reittier der SL über die mitgeschickte Rate, Gepackte bremsen', () => {
  const orc = { ...ada, id: 'orc', size: 1, ownerPlayerId: null };
  const c = {
    ...{ id: 'x', name: 'Ada', tokenId: 'ada', characterId: null, initiative: 1 },
    ...{ hidden: false, effects: [], rode: 6, grapples: ['orc'] },
  };
  const budget = (grapples: string[]) =>
    moveBudget(
      state('player', [{ ...ada, carrier: 'horse' }, { ...horse, rideSpeed: 24 }, orc], {
        characters: {},
        combat: { combatants: [{ ...c, grapples }] },
      }),
      { ...c, grapples },
    ).rideLimit;
  expect(budget([])).toBe(24);
  expect(budget(['orc'])).toBe(12);
});
