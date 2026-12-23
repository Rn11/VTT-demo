import { describe, expect, it } from 'vitest';
import { damageOf, followsAttack } from '../src/lib/quickPairs';

const ROLLS = [
  { label: 'Krummsäbel', expression: '1d20+5' },
  { label: 'Krummsäbel ⚔', expression: '1d6+3' },
  { label: 'Biss ⚔', expression: '1d6' },
  { label: 'Wahrnehmung', expression: '1d20+1' },
];

describe('Schnellwurf-Paare', () => {
  it('nennt die Waffe nur bei reinen Schadenswürfen', () => {
    expect(ROLLS.map((q) => damageOf(q.label))).toEqual([null, 'Krummsäbel', 'Biss', null]);
  });

  it('gruppiert Schaden nur mit dem Angriff gleichen Namens davor', () => {
    expect(ROLLS.map((_, i) => followsAttack(ROLLS, i))).toEqual([false, true, false, false]);
  });

  it('verträgt Stellen außerhalb der Liste', () => {
    expect(followsAttack(ROLLS, ROLLS.length)).toBe(false);
    expect(followsAttack([{ label: 'Biss ⚔', expression: '1d6' }], 0)).toBe(false);
  });
});
