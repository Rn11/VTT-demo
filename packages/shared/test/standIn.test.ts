import { describe, expect, it } from 'vitest';
import { absentOwners, GROUP_EYES, jointEyes, seesThrough, standInOf, standsFor } from '../src';

const seats = [
  { id: 'a' },
  { id: 'b', absence: 'a' },
  { id: 'c', absence: 'out' },
  { id: 'd', absence: 'gm' },
];

describe('Vertretung', () => {
  it('unterscheidet abwesend, SL und Mitspieler', () => {
    expect(seats.map(standInOf)).toEqual([null, 'a', null, null]);
    expect(standsFor(seats, 'a')).toEqual(['b']);
    expect([...absentOwners(seats)]).toEqual(['c']);
  });

  it('sieht mit gemeinsamen Augen nur durch die genannten Spieler', () => {
    const eyes = jointEyes(['a', 'b']);
    expect(['a', 'b', 'c', null].map((o) => seesThrough(o, eyes))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(seesThrough('c', GROUP_EYES)).toBe(true);
    expect(jointEyes(['a'])).toBe('a');
  });
});
