import { describe, expect, it } from 'vitest';
import { approach, easeOut, easeOutBack } from '../src/lib/easing';

describe('easing', () => {
  it('easeOut beginnt bei 0, endet bei 1 und steigt', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });

  it('easeOutBack schwingt kurz über 1 hinaus und landet bei 1', () => {
    expect(easeOutBack(0)).toBeCloseTo(0);
    expect(easeOutBack(1)).toBeCloseTo(1);
    expect(Math.max(...[0.6, 0.7, 0.8].map(easeOutBack))).toBeGreaterThan(1);
  });

  it('approach nähert sich unabhängig von der Bildrate gleich schnell an', () => {
    const oneStep = approach(0, 100, 32, 70);
    const twoSteps = approach(approach(0, 100, 16, 70), 100, 16, 70);
    expect(twoSteps).toBeCloseTo(oneStep, 6);
    expect(approach(0, 100, 10_000, 70)).toBeCloseTo(100);
  });
});
