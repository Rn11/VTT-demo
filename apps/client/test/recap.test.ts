import { describe, expect, it } from 'vitest';
import type { RollerStats, StatsResponse } from '@vtt/shared';
import { recapEntry } from '../src/lib/recap';

const none = { count: 0, sum: 0, crits: 0, fumbles: 0 };
const alex: RollerStats = {
  id: 'p1',
  name: 'Alex',
  rolls: 3,
  d20: { count: 2, sum: 25, crits: 1, fumbles: 0 },
  d100: none,
};
const stats = (recap: Partial<StatsResponse['recap']>): StatsResponse => ({
  session: { from: Date.now() - 1000, to: Date.now() },
  sessionRolls: [],
  totalRolls: [],
  recap: { combats: [], xp: 0, coins: 0, loot: [], levelUps: [], rolls: [], ...recap },
});

describe('Sitzungsrückblick', () => {
  it('schreibt nur Abschnitte mit Inhalt', () => {
    const body = recapEntry(stats({ combats: [4], xp: 150, rolls: [alex] }))!.body;
    expect(body).toContain('Kampf 1, Runden: 4');
    expect(body).toContain('EP: 150');
    expect(body).toContain('- Alex: 3 Würfe; W20 Schnitt 12,5, Krits 1, Patzer 0');
    expect(body).not.toContain('W100');
    expect(body).not.toContain('Stufenaufstiege');
  });

  it('liefert nichts ohne Ereignisse oder Protokoll', () => {
    expect(recapEntry(stats({}))).toBeNull();
    expect(recapEntry({ ...stats({ xp: 5 }), session: null })).toBeNull();
  });
});
