import { describe, expect, it } from 'vitest';
import { FALL_MS, FallenMark, isFallen, slashProgress } from '../src/components/map/FallenMark';

describe('gefallene Figuren', () => {
  it('fällt bei 0 LP (nur mit Höchstwert) oder Zustand „tot“', () => {
    expect(isFallen({ hp: 0, hpMax: 10, conditions: [] })).toBe(true);
    expect(isFallen({ hp: -3, hpMax: 10, conditions: [] })).toBe(true);
    expect(isFallen({ hp: 1, hpMax: 10, conditions: [] })).toBe(false);
    expect(isFallen({ hp: 0, hpMax: null, conditions: [] })).toBe(false);
    expect(isFallen({ hp: null, hpMax: null, conditions: ['dead'] })).toBe(true);
  });

  it('zieht erst den einen, dann den anderen Schnitt', () => {
    expect(slashProgress(0)).toEqual([0, 0]);
    const [a, b] = slashProgress(0.35);
    expect(a).toBeGreaterThan(0.5);
    expect(b).toBeGreaterThan(0);
    expect(b).toBeLessThan(a);
    expect(slashProgress(1)).toEqual([1, 1]);
  });
});

describe('FallenMark', () => {
  it('zeichnet das Endbild auch bei großem Zeitsprung und hört dann auf', () => {
    const m = new FallenMark();
    m.set(true, 40, true, 0);
    expect(m.tick(400)).toBe(true);
    expect(m.tick(FALL_MS + 500)).toBe(true); // Endbild
    expect(m.tick(FALL_MS + 600)).toBe(false);
  });

  it('spielt nach Heilen und erneutem Fallen wieder ab, ohne Animation gar nicht', () => {
    const m = new FallenMark();
    m.set(true, 40, true, 0);
    m.set(false, 40, true, 100);
    expect(m.g.visible).toBe(false);
    expect(m.tick(200)).toBe(false);
    m.set(true, 40, true, 1000);
    expect(m.tick(1100)).toBe(true);
    const still = new FallenMark();
    still.set(true, 40, false, 0);
    expect(still.g.visible).toBe(true);
    expect(still.tick(10)).toBe(false);
  });
});
