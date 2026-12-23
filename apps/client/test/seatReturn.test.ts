import { describe, expect, it } from 'vitest';
import type { Player } from '@vtt/shared';
import { openAlerts } from '../src/lib/alerts';
import { seatFor } from '../src/lib/seatReturn';
import type { GameState } from '../src/lib/store';

const player = (id: string, name: string): Player => ({ id, name, color: '#fff' });

describe('seatFor', () => {
  const players = [player('1', 'Cem'), player('2', 'Cem 2')];

  it('schlägt den Platz mit gleichem Namen vor, egal wie groß geschrieben', () => {
    expect(seatFor(' cem ', players)?.id).toBe('1');
    expect(seatFor('Cem 2', players)?.id).toBe('2');
  });

  it('rät bei unbekanntem Namen nicht', () => {
    expect(seatFor('Ce', players)).toBeUndefined();
  });
});

it('meldet der SL jeden Rückkehrer einmal', () => {
  const state = {
    me: { role: 'gm', name: 'SL' },
    safetyCard: null,
    seatReturns: [{ id: 'r1', name: 'Cem', code: '427' }],
  } as unknown as GameState;
  expect(openAlerts(state).map((a) => a.key)).toEqual(['return:r1']);
});
