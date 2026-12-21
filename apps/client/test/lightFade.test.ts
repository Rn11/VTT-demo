import { describe, expect, it } from 'vitest';
import { LIGHT_FADE_TAU, stepDarkness, stepLight } from '../src/lib/lightFade';

describe('stepLight', () => {
  it('springt bei neuen Figuren und „Weniger Bewegung“ sofort', () => {
    expect(stepLight(undefined, 200, 16, false)).toEqual({ shown: 200, busy: false });
    expect(stepLight(0, 200, 16, true)).toEqual({ shown: 200, busy: false });
  });

  it('wächst weich und kommt nach einigen Zeitkonstanten an', () => {
    const first = stepLight(0, 200, 16, false);
    expect(first.busy).toBe(true);
    expect(first.shown).toBeGreaterThan(0);
    expect(first.shown).toBeLessThan(100);
    let r = first;
    for (let t = 0; t < LIGHT_FADE_TAU * 8 && r.busy; t += 16)
      r = stepLight(r.shown, 200, 16, false);
    expect(r).toEqual({ shown: 200, busy: false });
  });

  it('blendet beim Löschen bis 0 ab', () => {
    const r = stepLight(200, 0, 50, false);
    expect(r.busy).toBe(true);
    expect(r.shown).toBeLessThan(200);
    expect(stepLight(0.3, 0, 16, false)).toEqual({ shown: 0, busy: false });
  });
});

describe('stepDarkness', () => {
  it('zieht der Lichtstufe weich nach und kommt an', () => {
    expect(stepDarkness(undefined, 0.75, 16, false)).toEqual({ shown: 0.75, busy: false });
    expect(stepDarkness(0, 0.75, 16, true)).toEqual({ shown: 0.75, busy: false });
    const first = stepDarkness(0, 0.75, 100, false);
    expect(first.busy).toBe(true);
    expect(first.shown).toBeGreaterThan(0);
    expect(first.shown).toBeLessThan(0.75);
    expect(stepDarkness(0, 0.75, 5000, false)).toEqual({ shown: 0.75, busy: false });
  });
});
