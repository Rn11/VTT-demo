import { describe, expect, it } from 'vitest';
import { ambientInterval } from '../src/components/map/renderLoop';

describe('ambientInterval', () => {
  it('zeichnet auf schnellen Geräten mit ~20 B/s', () => {
    expect(ambientInterval(0)).toBe(50);
    expect(ambientInterval(4)).toBe(50);
  });

  it('wird bei teurem Zeichnen seltener, aber nie langsamer als 4 B/s', () => {
    expect(ambientInterval(20)).toBe(100);
    expect(ambientInterval(500)).toBe(250);
    expect(ambientInterval(Number.NaN)).toBe(50);
  });
});
