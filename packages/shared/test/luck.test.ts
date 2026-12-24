import { describe, expect, it } from 'vitest';
import { holdsLuck, luckOf, naturalD20, rerollD20, rollDice } from '../src';

const seq = (...values: number[]) => {
  const left = [...values];
  return () => left.shift()!;
};
const roll = (expression: string, ...dice: number[]) => rollDice(expression, seq(...dice));

describe('Inspiration und Glücksmarke', () => {
  it('nur D&D 5e und Shadowdark kennen eine Marke', () => {
    expect(luckOf('dnd5e')).toBe('inspiration');
    expect(luckOf('shadowdark')).toBe('luck');
    expect(luckOf('coc7')).toBeNull();
    expect(holdsLuck({ templateId: 'dnd5e', values: { inspiration: true } })).toBe(true);
    expect(holdsLuck({ templateId: 'dnd5e', values: { luck: true } })).toBe(false);
    expect(holdsLuck({ templateId: 'coc7', values: { luck: 50 } })).toBe(false);
  });

  it('Inspiration: das bessere Ergebnis zählt', () => {
    const better = rerollD20('2014', roll('d20+3', 5), 'inspiration', seq(14))!;
    expect(better).toMatchObject({ total: 17, luck: 'inspiration' });
    expect(better.terms[0]).toMatchObject({
      rolls: [
        { value: 5, kept: false, rerolled: true },
        { value: 14, kept: true },
      ],
    });
    const worse = rerollD20('2014', roll('d20+3', 12), 'inspiration', seq(4))!;
    expect(worse.total).toBe(15);
    expect(worse.terms[0]).toMatchObject({
      rolls: [
        { value: 12, kept: true },
        { value: 4, kept: false },
      ],
    });
  });

  it('Glücksmarke: das neue Ergebnis gilt, auch wenn es schlechter ist', () => {
    const next = rerollD20('2014', roll('d20+2', 12), 'luck', seq(1))!;
    expect(next.total).toBe(3);
    expect(naturalD20(next)).toBe(1);
  });

  it('Nachteil bleibt, übrige Würfel bleiben liegen', () => {
    const next = rerollD20('2014', roll('2d20kl1+1d4', 3, 18, 2), 'inspiration', seq(15, 9))!;
    expect(next.total).toBe(11);
  });

  it('ohne echten W20 kein Wiederwurf', () => {
    expect(rerollD20('2014', roll('2d6', 1, 1), 'luck', seq(6, 6))).toBeNull();
    expect(rerollD20('2014', roll('d20*0+15', 4), 'luck', seq(6))).toBeNull();
  });
});
