import { describe, expect, it } from 'vitest';
import type { Scene, Token } from '@vtt/shared';
import { playerSight } from '../src/sight';

const scene = {
  id: 's1',
  mapWidth: 2000,
  mapHeight: 2000,
  gridSize: 50,
  darkness: 1,
  fog: { enabled: false, shapes: [] },
  walls: [],
  doors: [],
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

  it('lässt ohne Dunkelheit und Nebel alles durch', () => {
    const lit = playerSight({ ...scene, darkness: 0.2 }, [], 'p1');
    expect(lit.walls([[1500, 1500, 1800, 1500]])).toHaveLength(1);
    expect(lit.seesToken(token({ x: 1900 }))).toBe(true);
  });
});
