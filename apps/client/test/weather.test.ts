import { describe, expect, it } from 'vitest';
import { particleAt, particleCount, WEATHERS } from '../src/components/map/weather';

describe('Wetter-Partikel', () => {
  it('bleiben innerhalb der Fläche und sind reproduzierbar', () => {
    for (const w of ['rain', 'snow'] as const)
      for (let i = 0; i < 50; i++) {
        const p = particleAt(w, i, 12.34, 800, 600);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThan(800);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThan(600);
        expect(particleAt(w, i, 12.34, 800, 600)).toEqual(p);
      }
  });

  it('Anzahl hängt von der Fläche ab und ist gedeckelt', () => {
    expect(particleCount('none', 4000, 4000)).toBe(0);
    expect(particleCount('rain', 4000, 4000)).toBe(300);
    expect(particleCount('rain', 800, 600)).toBeLessThan(particleCount('rain', 1600, 1200));
    expect(WEATHERS).toContain('mist');
    // Niedrigere Grafikqualität: nur ein Teil der Teilchen, nie weniger als 4.
    expect(particleCount('rain', 4000, 4000, 0.35)).toBe(105);
    expect(particleCount('rain', 100, 100, 0.35)).toBe(4);
  });

  it('Regen fällt nach unten', () => {
    const a = particleAt('rain', 3, 0, 10_000, 10_000);
    const b = particleAt('rain', 3, 0.1, 10_000, 10_000);
    expect(b.y).toBeGreaterThan(a.y);
  });
});
