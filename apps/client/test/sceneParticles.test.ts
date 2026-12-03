import { describe, expect, it } from 'vitest';
import { moteAt, moteCount, SCENE_PARTICLES } from '../src/components/map/sceneParticles';
import { pingFrame } from '../src/components/map/pingWave';

describe('Schwebeteilchen', () => {
  it('bleiben im Bild (mit Rand) und sind reproduzierbar', () => {
    for (const k of ['fireflies', 'dust', 'ash'] as const)
      for (let i = 0; i < 60; i++) {
        const m = moteAt(k, i, 37.5, 800, 600, 1234, -987);
        expect(m.x).toBeGreaterThanOrEqual(-40);
        expect(m.x).toBeLessThan(840);
        expect(m.y).toBeGreaterThanOrEqual(-40);
        expect(m.y).toBeLessThan(640);
        expect(m.alpha).toBeGreaterThanOrEqual(0);
        expect(m.alpha).toBeLessThanOrEqual(1);
        expect(moteAt(k, i, 37.5, 800, 600, 1234, -987)).toEqual(m);
      }
  });

  it('Anzahl hängt von der Fläche ab und ist gedeckelt', () => {
    expect(SCENE_PARTICLES).toEqual(['none', 'fireflies', 'dust', 'ash']);
    expect(moteCount('none', 4000, 4000)).toBe(0);
    expect(moteCount('ash', 4000, 4000)).toBe(26);
    expect(moteCount('fireflies', 4000, 4000)).toBe(12);
    expect(moteCount('dust', 390, 700)).toBeLessThan(moteCount('dust', 1600, 1000));
  });

  it('Asche fällt, Glut steigt', () => {
    const ash = (t: number) => moteAt('ash', 1, t, 10_000, 10_000);
    const ember = (t: number) => moteAt('ash', 8, t, 10_000, 10_000);
    expect(ash(0.5).y).toBeGreaterThan(ash(0).y);
    expect(ember(0.5).y).toBeLessThan(ember(0).y);
    expect(ember(0).glow).toBe(true);
    expect(ash(0).glow).toBe(false);
  });

  it('bleiben spärlich: Full-HD-Bildschirm höchstens ~25 Teilchen', () => {
    for (const k of ['fireflies', 'dust', 'ash'] as const)
      expect(moteCount(k, 1920, 1080)).toBeLessThanOrEqual(26);
    expect(moteCount('fireflies', 1920, 1080)).toBeLessThanOrEqual(12);
  });

  it('Kartenverschiebung zieht Teilchen mit', () => {
    const a = moteAt('dust', 2, 0, 10_000, 10_000, 0, 0);
    const b = moteAt('dust', 2, 0, 10_000, 10_000, 100, 0);
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.x - a.x).toBeLessThan(100);
  });
});

describe('Ping-Welle', () => {
  it('Ringe wachsen und verblassen, am Ende ist alles weg', () => {
    const early = pingFrame(0.1, false);
    const later = pingFrame(0.3, false);
    expect(later.rings[0]!.r).toBeGreaterThan(early.rings[0]!.r);
    expect(later.rings[0]!.alpha).toBeLessThan(early.rings[0]!.alpha);
    const end = pingFrame(1, false);
    expect(end.rings).toEqual([]);
    expect(end.dot.alpha).toBe(0);
    expect(end.label).toBe(0);
  });

  it('bei weniger Bewegung: fester Ring ohne Druckwelle', () => {
    const a = pingFrame(0.1, true);
    const b = pingFrame(0.5, true);
    expect(a.shock.alpha).toBe(0);
    expect(a.rings).toHaveLength(1);
    expect(b.rings[0]!.r).toBe(a.rings[0]!.r);
    expect(b.dot.r).toBe(a.dot.r);
  });
});
