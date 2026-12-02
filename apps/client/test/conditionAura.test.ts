import { describe, expect, it } from 'vitest';
import { auraConditions, particleAt } from '../src/components/map/ConditionAura';

describe('Zustands-Auren', () => {
  it('nimmt nur Zustände mit Aura, in fester Reihenfolge', () => {
    expect(auraConditions(['dead', 'bleeding', 'poisoned', 'prone'])).toEqual([
      'poisoned',
      'bleeding',
    ]);
    expect(auraConditions([])).toEqual([]);
  });

  it('Teilchen bleiben nahe der Figur und blenden an den Enden aus', () => {
    const r = 50;
    for (const motion of ['rise', 'fall', 'orbit', 'crown', 'spin', 'wisp'] as const)
      for (let i = 0; i < 6; i++)
        for (const phase of [0, 0.25, 0.5, 0.99]) {
          const p = particleAt(motion, i, 6, phase, r);
          expect(Math.hypot(p.x, p.y)).toBeLessThan(r * 2);
          expect(p.alpha).toBeGreaterThanOrEqual(0);
          expect(p.alpha).toBeLessThanOrEqual(1);
        }
    // Aufsteigend: erstes Teilchen startet unsichtbar am Boden.
    expect(particleAt('rise', 0, 4, 0, r).alpha).toBeCloseTo(0);
  });
});
