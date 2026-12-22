import { describe, expect, it } from 'vitest';
import { clock, turnTimeLeft } from '../src/lib/turnTimer';

describe('Zug-Timer', () => {
  it('zählt herunter und zeigt überzogene Zeit', () => {
    expect(turnTimeLeft(1000, 60, 1000)).toBe(60);
    expect(turnTimeLeft(1000, 60, 31_000)).toBe(30);
    expect(turnTimeLeft(1000, 60, 68_000)).toBe(-7);
    // Uhr des Geräts geht nach: nie mehr als die volle Zeit.
    expect(turnTimeLeft(5000, 60, 1000)).toBe(60);
  });

  it('schreibt Minuten und Sekunden', () => {
    expect([clock(65), clock(0), clock(-7)]).toEqual(['1:05', '0:00', '−0:07']);
  });
});
