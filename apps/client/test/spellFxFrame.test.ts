import { describe, expect, it } from 'vitest';
import { pointInPolygon, shapeCircle } from '@vtt/shared';
import { seededRandom } from '../src/components/map/templates';
import {
  AREA_PARTICLES_MAX,
  FX_STYLES,
  SPELL_FX_MS,
  boltPath,
  glowAlpha,
  particleCount,
  particleFrame,
  ringFrame,
  scatter,
} from '../src/components/map/spellFxFrame';

describe('Zaubereffekte', () => {
  it('dauern unter einer Sekunde und enden unsichtbar', () => {
    expect(SPELL_FX_MS).toBeLessThan(1000);
    expect(glowAlpha(0)).toBe(0);
    expect(glowAlpha(1)).toBe(0);
    for (const { rings } of Object.values(FX_STYLES))
      for (let i = 0; i < rings; i++) expect(ringFrame(i, rings, 1)).toBeNull();
  });

  it('begrenzen die Teilchen großer Flächen und folgen der Grafikqualität', () => {
    expect(particleCount(10, 35, 35, 1)).toBe(10);
    expect(particleCount(10, 9999, 35, 1)).toBe(AREA_PARTICLES_MAX);
    expect(particleCount(10, 35, 35, 0.35)).toBe(4);
  });

  it('streuen Teilchen nur in den Umriss, auch bei einer schmalen Wand', () => {
    const wall = shapeCircle({ shape: 'line', x: 100, y: 100, cells: 12, angle: 30 }, 70);
    const seeds = scatter(wall, 60, seededRandom('wand'));
    expect(seeds.length).toBeGreaterThan(40);
    for (const s of seeds)
      expect(pointInPolygon(wall.poly!, wall.x + s.x, wall.y + s.y)).toBe(true);
  });

  it('bewegen Teilchen je nach Art', () => {
    const seed = { x: 10, y: 0, scale: 1, delay: 0 };
    expect(particleFrame(seed, 'rise', 0.3, 35)!.y).toBeLessThan(0);
    expect(particleFrame(seed, 'burst', 0.3, 35)!.x).toBeGreaterThan(10);
    expect(particleFrame(seed, 'still', 0.3, 35)).toMatchObject({ x: 10, y: 0 });
    expect(particleFrame({ ...seed, delay: 0.3 }, 'rise', 0.2, 35)).toBeNull();
    expect(particleFrame(seed, 'rise', 1, 35)).toBeNull();
  });

  it('lassen den Blitz genau am Ziel einschlagen', () => {
    expect(boltPath(5, 7, 50, seededRandom('b')).slice(-2)).toEqual([5, 7]);
  });
});
