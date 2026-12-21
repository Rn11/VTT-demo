import { describe, expect, it } from 'vitest';
import { deathDamage, deathSaveStep, deathSavesFromValues, deathState } from '../src/deathsave';

describe('deathSaveStep', () => {
  const zero = { success: 0, fail: 0 };
  it('ab 10 Erfolg, darunter Misserfolg, 1 zählt doppelt', () => {
    expect(deathSaveStep(zero, 10)).toMatchObject({
      roll: 'success',
      saves: { success: 1, fail: 0 },
    });
    expect(deathSaveStep(zero, 9)).toMatchObject({ roll: 'fail', saves: { success: 0, fail: 1 } });
    // Bonus (Aura des Schutzes) zählt nur gegen den SG, nicht für 1 und 20.
    expect(deathSaveStep(zero, 8, 3).roll).toBe('success');
    expect(deathSaveStep(zero, 17, 3).roll).toBe('success');
    expect(deathSaveStep(zero, 1, 3).roll).toBe('critFail');
    expect(deathSaveStep(zero, 1)).toMatchObject({ roll: 'critFail', saves: { fail: 2 } });
  });

  it('drei Erfolge = stabil, drei Misserfolge = tot', () => {
    expect(deathSaveStep({ success: 2, fail: 2 }, 15).state).toBe('stable');
    expect(deathSaveStep({ success: 2, fail: 2 }, 5).state).toBe('dead');
    expect(deathSaveStep({ success: 0, fail: 2 }, 1).saves.fail).toBe(3);
  });

  it('natürliche 20: wieder wach, Zähler zurück', () => {
    expect(deathSaveStep({ success: 1, fail: 2 }, 20)).toEqual({
      saves: zero,
      roll: 'critSuccess',
      state: 'revived',
    });
  });
});

describe('deathDamage', () => {
  it('Schaden bei 0 TP = ein Misserfolg; stabil verliert die Erfolge', () => {
    expect(deathDamage({ success: 2, fail: 0 })).toEqual({ success: 2, fail: 1 });
    expect(deathDamage({ success: 3, fail: 1 })).toEqual({ success: 0, fail: 2 });
    expect(deathState(deathDamage({ success: 0, fail: 2 }))).toBe('dead');
  });
});

describe('deathSavesFromValues', () => {
  it('liest Zahlen und Text, begrenzt auf 0–3', () => {
    expect(deathSavesFromValues({ deathSuccess: '2', deathFail: 7 })).toEqual({
      success: 2,
      fail: 3,
    });
    expect(deathSavesFromValues({ deathSuccess: '', deathFail: -1 })).toEqual({
      success: 0,
      fail: 0,
    });
  });
});
