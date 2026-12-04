import { describe, expect, it } from 'vitest';
import type { Combat } from '@vtt/shared';
import { visibleCombat } from '../src/visibility';

describe('Sichtbarkeit Standardaktionen', () => {
  it('Helfen gegen eine Figur, die der Spieler nicht sieht: Ziel bleibt beim SL', () => {
    const combat: Combat = {
      active: true,
      round: 1,
      currentId: 'a',
      combatants: [
        {
          id: 'a',
          name: 'Ada',
          tokenId: 't-a',
          characterId: null,
          initiative: 9,
          hidden: false,
          effects: [],
          help: 't-secret',
        },
        {
          id: 'b',
          name: 'Bo',
          tokenId: 't-b',
          characterId: null,
          initiative: 5,
          hidden: false,
          effects: [],
          help: 't-seen',
        },
      ],
    };
    const player = { role: 'player' as const, playerId: 'p', name: 'P' };
    const sees = (id: string) => id !== 't-secret';
    const out = visibleCombat(player, combat, sees);
    expect(out.combatants[0]).not.toHaveProperty('help');
    expect(out.combatants[1]!.help).toBe('t-seen');
    expect(visibleCombat({ role: 'gm', playerId: null, name: 'SL' } as never, combat, sees)).toBe(
      combat,
    );
  });
});

describe('Sichtbarkeit Packen', () => {
  it('Gepackte Figuren, die der Spieler nicht sieht, bleiben beim SL', () => {
    const base = { characterId: null, initiative: 9, hidden: false, effects: [] };
    const combat: Combat = {
      active: true,
      round: 1,
      currentId: 'a',
      combatants: [
        { ...base, id: 'a', name: 'Ada', tokenId: 't-a', grapples: ['t-secret', 't-seen'] },
        { ...base, id: 'b', name: 'Bo', tokenId: 't-b', grapples: ['t-secret'] },
      ],
    };
    const player = { role: 'player' as const, playerId: 'p', name: 'P' };
    const out = visibleCombat(player, combat, (id) => id !== 't-secret');
    expect(out.combatants[0]!.grapples).toEqual(['t-seen']);
    expect(out.combatants[1]).not.toHaveProperty('grapples');
  });
});
