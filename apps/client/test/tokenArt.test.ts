import { describe, expect, it } from 'vitest';
import { badgeSpots } from '../src/components/map/tokenArt';

describe('Zustands-Plaketten', () => {
  it('liegen auf dem Kreis und überlappen nicht', () => {
    const spots = badgeSpots(4, 40, 14);
    expect(spots).toHaveLength(4);
    for (const s of spots) expect(Math.hypot(s.x, s.y)).toBeCloseTo(40);
    for (let i = 1; i < spots.length; i++) {
      const d = Math.hypot(spots[i]!.x - spots[i - 1]!.x, spots[i]!.y - spots[i - 1]!.y);
      expect(d).toBeGreaterThanOrEqual(14);
    }
  });

  it('beginnt oben rechts', () => {
    const [first] = badgeSpots(1, 40, 14);
    expect(first!.x).toBeGreaterThan(0);
    expect(first!.y).toBeLessThan(0);
  });

  it('liefert nichts bei Unsinn', () => {
    expect(badgeSpots(0, 40, 14)).toEqual([]);
    expect(badgeSpots(3, 0, 14)).toEqual([]);
  });
});
