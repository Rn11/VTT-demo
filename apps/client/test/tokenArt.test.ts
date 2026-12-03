import { describe, expect, it } from 'vitest';
import { badgeSpots, HP_ARC, hpColor } from '../src/components/map/tokenArt';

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

describe('LP-Bogen', () => {
  it('liegt oben über der Figur', () => {
    expect(HP_ARC.start).toBeLessThan(HP_ARC.end);
    for (const a of [HP_ARC.start, HP_ARC.end, (HP_ARC.start + HP_ARC.end) / 2])
      expect(Math.sin(a)).toBeLessThan(0);
  });

  it('kollidiert nicht mit der ersten Zustands-Plakette', () => {
    const [first] = badgeSpots(1, 40, 14);
    expect(Math.atan2(first!.y, first!.x)).toBeGreaterThan(HP_ARC.end);
  });

  it('färbt nach verbleibenden LP', () => {
    expect(hpColor(1)).not.toBe(hpColor(0.4));
    expect(hpColor(0.4)).not.toBe(hpColor(0.1));
  });
});
