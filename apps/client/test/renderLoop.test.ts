import { describe, expect, it } from 'vitest';
import { ambientInterval } from '../src/components/map/renderLoop';

describe('ambientInterval', () => {
  it('zeichnet auf schnellen Geräten mit ~20 B/s', () => {
    expect(ambientInterval(0)).toBe(50);
    expect(ambientInterval(4)).toBe(50);
  });

  it('wird bei teurem Zeichnen seltener, aber nie seltener als 1 B/s', () => {
    expect(ambientInterval(20)).toBe(100);
    expect(ambientInterval(150)).toBe(750);
    expect(ambientInterval(500)).toBe(1000);
    expect(ambientInterval(Number.NaN)).toBe(50);
  });

  it('hält die Mindestpause der Grafikqualität ein', () => {
    expect(ambientInterval(0, 200)).toBe(200);
    expect(ambientInterval(60, 200)).toBe(300);
  });
});
