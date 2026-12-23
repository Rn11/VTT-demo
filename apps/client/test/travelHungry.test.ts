import { describe, expect, it } from 'vitest';
import { hungryByDays } from '../src/lib/travel';

describe('hungryByDays', () => {
  it('fasst Hungernde mit gleich vielen Tagen zusammen, die längste Lücke zuerst', () => {
    const hungry = [
      { name: 'Ada', days: 1 },
      { name: 'Alrik', days: 2 },
      { name: 'Bea', days: 1 },
    ];
    expect(hungryByDays(hungry)).toEqual([
      { days: 2, names: ['Alrik'] },
      { days: 1, names: ['Ada', 'Bea'] },
    ]);
  });

  it('bleibt leer, wenn alle satt werden', () => {
    expect(hungryByDays([])).toEqual([]);
  });
});
