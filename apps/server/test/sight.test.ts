import { describe, expect, it } from 'vitest';
import type { Scene, Token } from '@vtt/shared';
import { playerDarkView, playerSight } from '../src/sight';

const scene = {
  id: 's1',
  mapWidth: 2000,
  mapHeight: 2000,
  gridSize: 50,
  darkness: 1,
  fog: { enabled: false, shapes: [] },
  walls: [],
  doors: [],
  lights: [],
} as unknown as Scene;
const token = (over: Partial<Token>): Token =>
  ({
    id: 't',
    sceneId: 's1',
    x: 100,
    y: 100,
    size: 1,
    light: 0,
    darkvision: 0,
    blindsight: 0,
    tremorsense: 0,
    truesight: 0,
    conditions: [],
    hidden: false,
    ownerPlayerId: 'p1',
    ...over,
  }) as Token;

describe('Spielersicht', () => {
  it('schickt von langen Wänden nur das bekannte Stück', () => {
    const sight = playerSight(scene, [token({ light: 2 })], 'p1');
    // Licht reicht 2 × (2 + 0,5) Felder = 250 px um (100, 100).
    const [piece, ...rest] = sight.walls([[300, 0, 300, 1900]]);
    expect(rest).toEqual([]);
    expect(piece![0]).toBe(300);
    expect(piece![3]).toBeLessThan(500);
    expect(sight.walls([[1500, 1500, 1800, 1500]])).toEqual([]);
  });

  it('zeigt fremde Lichtquellen nur in Sichtlinie', () => {
    const own = token({});
    const torch = token({ id: 'x', ownerPlayerId: null, x: 600, light: 1 });
    const open = playerSight(scene, [own, torch], 'p1');
    expect(open.seesToken(torch)).toBe(true);
    const walled = playerSight({ ...scene, walls: [[300, 0, 300, 400]] }, [own, torch], 'p1');
    expect(walled.seesToken(torch)).toBe(false);
  });

  it('ohne eigene Figur gilt die Sicht der Gruppe, nicht alles Beleuchtete', () => {
    const walled = { ...scene, walls: [[300, 0, 300, 2000]] } as Scene;
    const ally = token({ id: 'a', ownerPlayerId: 'p2', darkvision: 2 });
    const near = token({ id: 'n', ownerPlayerId: null, x: 250, light: 1 });
    const secret = token({ id: 's', ownerPlayerId: null, x: 900, light: 2 });
    const all = [ally, near, secret];
    const sight = playerSight(walled, all, 'p1');
    expect(all.map((t) => sight.seesToken(t))).toEqual([true, true, false]);
    expect(sight.walls([[850, 50, 950, 50]])).toEqual([]);
    expect(playerDarkView(walled, all, 'p1')).toEqual(playerDarkView(walled, all, 'p2'));

    // Ohne Figur der Gruppe (versteckte zählen nicht) bleibt alles dunkel.
    for (const rest of [
      [near, secret],
      [{ ...ally, hidden: true }, near, secret],
    ]) {
      const none = playerSight(walled, rest, 'p1');
      expect(rest.some((t) => none.seesToken(t))).toBe(false);
      expect(none.walls(walled.walls)).toEqual([]);
      expect(playerDarkView(walled, rest, 'p1').lights).toEqual([]);
    }
  });

  it('lässt ohne Dunkelheit und Nebel alles durch', () => {
    const lit = playerSight({ ...scene, darkness: 0.2 }, [], 'p1');
    expect(lit.walls([[1500, 1500, 1800, 1500]])).toHaveLength(1);
    expect(lit.seesToken(token({ x: 1900 }))).toBe(true);
  });

  it('Unsichtbare SL-Figuren nur mit Blindsicht, Erschütterungssinn oder Wahrer Sicht in Reichweite', () => {
    const lit = { ...scene, darkness: 0 };
    const ghost = token({ id: 'g', ownerPlayerId: null, x: 300, conditions: ['invisible'] });
    expect(playerSight(lit, [token({}), ghost], 'p1').seesToken(ghost)).toBe(false);
    for (const sense of ['blindsight', 'tremorsense', 'truesight'] as const) {
      const near = playerSight(lit, [token({ [sense]: 4 }), ghost], 'p1');
      expect(near.seesToken(ghost)).toBe(true);
      const short = playerSight(lit, [token({ [sense]: 2 }), ghost], 'p1');
      expect(short.seesToken(ghost)).toBe(false);
    }
    // Wand dazwischen hält alle Sinne auf.
    const walled = { ...lit, walls: [[200, 0, 200, 400]] } as Scene;
    expect(playerSight(walled, [token({ truesight: 6 }), ghost], 'p1').seesToken(ghost)).toBe(
      false,
    );
    // Unsichtbare Gefährten (Spielerfiguren) bleiben sichtbar.
    const ally = { ...ghost, ownerPlayerId: 'p2' };
    expect(playerSight(lit, [token({}), ally], 'p1').seesToken(ally)).toBe(true);
  });

  it('Erschütterungssinn zeigt Figuren im Dunkeln, Blindsicht und Wahre Sicht auch die Karte', () => {
    const foe = token({ id: 'f', ownerPlayerId: null, x: 300 });
    expect(playerSight(scene, [token({}), foe], 'p1').seesToken(foe)).toBe(false);
    const tremor = playerSight(scene, [token({ tremorsense: 4 }), foe], 'p1');
    expect(tremor.seesToken(foe)).toBe(true);
    expect(tremor.walls([[300, 50, 300, 150]])).toEqual([]);
    for (const sense of ['blindsight', 'truesight'] as const) {
      const s = playerSight(scene, [token({ [sense]: 4 }), foe], 'p1');
      expect(s.seesToken(foe)).toBe(true);
      expect(s.walls([[300, 50, 300, 150]])).toHaveLength(1);
    }
  });

  it('Licht unsichtbarer SL-Figuren verrät nichts; bewusstlose Figuren nehmen nichts wahr', () => {
    const ghost = token({
      id: 'g',
      ownerPlayerId: null,
      x: 600,
      light: 2,
      conditions: ['invisible'],
    });
    const blind = playerSight(scene, [token({}), ghost], 'p1');
    expect(playerDarkView(scene, [token({}), ghost], 'p1').lights).toEqual([]);
    expect(blind.seesToken(ghost)).toBe(false);
    const sees = playerDarkView(scene, [token({ truesight: 12 }), ghost], 'p1');
    expect(sees.lights.length).toBeGreaterThan(1);
    const out = token({ truesight: 12, conditions: ['unconscious'] });
    expect(playerSight(scene, [out, ghost], 'p1').seesToken(ghost)).toBe(false);
  });
});
