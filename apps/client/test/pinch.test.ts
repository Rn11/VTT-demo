import { describe, expect, it } from 'vitest';
import { MAX_SCALE, distance, midpoint, pinchTransform } from '../src/lib/pinch';

describe('pinchTransform', () => {
  it('verdoppelt Maßstab bei doppeltem Fingerabstand, Anker bleibt unter Mitte', () => {
    const start = { dist: 100, scale: 1, anchor: { x: 50, y: 40 } };
    const r = pinchTransform(start, { x: 200, y: 100 }, 200);
    expect(r.scale).toBe(2);
    expect(r.x + start.anchor.x * r.scale).toBe(200);
    expect(r.y + start.anchor.y * r.scale).toBe(100);
  });

  it('begrenzt Maßstab', () => {
    const r = pinchTransform({ dist: 10, scale: 4, anchor: { x: 0, y: 0 } }, { x: 0, y: 0 }, 1000);
    expect(r.scale).toBe(MAX_SCALE);
  });

  it('Abstand 0 beim Start ändert nichts', () => {
    const r = pinchTransform({ dist: 0, scale: 1.5, anchor: { x: 0, y: 0 } }, { x: 0, y: 0 }, 50);
    expect(r.scale).toBe(1.5);
  });

  it('distance/midpoint', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(midpoint({ x: 0, y: 0 }, { x: 4, y: 2 })).toEqual({ x: 2, y: 1 });
  });
});
