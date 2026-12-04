import { describe, expect, it } from 'vitest';
import {
  addGrapple,
  contestWon,
  dragFactor,
  grapplerOf,
  pushTarget,
  releaseGrapple,
  sizeAllows,
  sizeRank,
  type Combat,
} from '../src';

const combat: Combat = {
  active: true,
  round: 1,
  currentId: 'a',
  combatants: [
    {
      id: 'a',
      name: 'Ada',
      tokenId: 'ta',
      characterId: null,
      initiative: 9,
      hidden: false,
      effects: [],
    },
    {
      id: 'b',
      name: 'Bo',
      tokenId: 'tb',
      characterId: null,
      initiative: 5,
      hidden: false,
      effects: [],
    },
  ],
};

describe('Packen und Stoßen', () => {
  it('Größe: höchstens eine Kategorie größer', () => {
    expect(sizeRank(0.5)).toBe(0);
    expect(sizeRank(1)).toBe(2);
    expect(sizeAllows(1, 2)).toBe(true);
    expect(sizeAllows(1, 3)).toBe(false);
    expect(sizeAllows(0.5, 1)).toBe(false);
    expect(sizeAllows(2, 3)).toBe(true);
  });

  it('Gleichstand verliert der Angreifer', () => {
    expect(contestWon(12, 12)).toBe(false);
    expect(contestWon(13, 12)).toBe(true);
  });

  it('Bewegung halb, außer alle Gepackten sind zwei Kategorien kleiner', () => {
    expect(dragFactor(1, [])).toBe(1);
    expect(dragFactor(1, [1])).toBe(0.5);
    expect(dragFactor(1, [0.5])).toBe(1);
    expect(dragFactor(3, [1, 2])).toBe(0.5);
  });

  it('Wegstoßen: ein Feld in Stoßrichtung (acht Richtungen)', () => {
    expect(pushTarget({ x: 0, y: 0 }, { x: 50, y: 0 }, 50)).toEqual({ x: 100, y: 0 });
    expect(pushTarget({ x: 0, y: 0 }, { x: 50, y: 50 }, 50)).toEqual({ x: 100, y: 100 });
    expect(pushTarget({ x: 50, y: 50 }, { x: 40, y: 0 }, 50)).toEqual({ x: 40, y: -50 });
  });

  it('Griffe hinzufügen und lösen, ohne Doppelte', () => {
    const one = addGrapple(addGrapple(combat, 'a', 'tb'), 'a', 'tb');
    expect(one.combatants[0]!.grapples).toEqual(['tb']);
    expect(grapplerOf(one, 'tb')?.id).toBe('a');
    const none = releaseGrapple(one, 'tb');
    expect(none.combatants[0]).not.toHaveProperty('grapples');
    expect(releaseGrapple(combat, 'tb')).toBe(combat);
  });
});
