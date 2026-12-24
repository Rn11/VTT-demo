import { describe, expect, it } from 'vitest';
import type { Character, Combat, Scene, Token } from '@vtt/shared';
import { reachZones } from '../src/lib/reachZones';
import type { GameState } from '../src/lib/store';

const scene = { id: 's', gridSize: 100, gridDistance: 1.5, gridUnit: 'm' } as Scene;
const sheet = (id: string, owner: string | null, reaches: number[]) =>
  ({
    id,
    templateId: 'dnd5e',
    values: {},
    items: [],
    ownerPlayerId: owner,
    quickRolls: reaches.map((melee) => ({
      label: `H${melee}`,
      expression: 'd20',
      range: { melee },
    })),
  }) as unknown as Character;
const token = (id: string, x: number) =>
  ({ id, sceneId: 's', x, y: 0, size: 1, hp: 10, characterId: id, ownerPlayerId: null }) as Token;

const stage = (role: 'gm' | 'player', active = true) => ({
  me: { role, playerId: 'p' } as GameState['me'],
  combat: { active, combatants: [] } as unknown as Combat,
  tokens: { ada: token('ada', 0), oger: token('oger', 200), fern: token('fern', 2000) },
  characters: {
    ada: sheet('ada', 'p', [1.5, 3]),
    oger: sheet('oger', null, [3]),
    fern: sheet('fern', null, [3]),
  },
});
const from = { x: 0, y: 0 };
const to = { x: -300, y: 0 };

describe('reachZones', () => {
  it('Spieler sehen nur die eigene Reichweite, an der gezogenen Stelle', () => {
    const zones = reachZones(stage('player'), scene, 'ada', from, to);
    expect(zones.map((z) => [z.x, z.cells, z.foe])).toEqual([
      [-300, 1, false],
      [-300, 2, false],
    ]);
  });

  it('SL sieht dazu Gegner, deren Reichweite berührt ist', () => {
    const zones = reachZones(stage('gm'), scene, 'ada', from, to);
    expect(zones.filter((z) => z.foe).map((z) => [z.x, z.cells])).toEqual([[200, 2]]);
  });

  it('außerhalb des Kampfs nichts', () => {
    expect(reachZones(stage('gm', false), scene, 'ada', from, to)).toEqual([]);
  });
});
