import { describe, expect, it } from 'vitest';
import { BUILTIN_ENTRIES, isMobRoll, rolledHp, type QuickRoll } from '../src';

describe('rolledHp', () => {
  const max = (sides: number) => sides;
  const one = () => 1;

  it('würfelt die Trefferwürfel samt Bonus, mindestens 1', () => {
    expect(rolledHp('2d6', max)).toBe(12);
    expect(rolledHp('2W8+2', one)).toBe(4);
    expect(rolledHp('1d4-1', one)).toBe(1);
  });

  it('ohne lesbare Trefferwürfel null (dann gilt der Durchschnitt)', () => {
    expect(rolledHp('', one)).toBeNull();
    expect(rolledHp(undefined, one)).toBeNull();
    expect(rolledHp('12', one)).toBeNull();
    expect(rolledHp('2d6 Kobolde', one)).toBeNull();
  });

  it('liest die Trefferwürfel aller eingebauten Monster', () => {
    const broken = BUILTIN_ENTRIES.filter(
      (e) => e.monster && rolledHp(e.monster.hitDice, one) === null,
    );
    expect(broken.map((e) => e.name)).toEqual([]);
  });
});

describe('isMobRoll', () => {
  const damage: QuickRoll = { label: 'Biss ⚔', expression: '1d6' };
  const ok = (q: Partial<QuickRoll>) =>
    isMobRoll([{ label: 'Biss', expression: 'd20+4', ...q }, damage], 0);

  it('nimmt nur Angriffe mit Schaden, die keinen Zauberplatz kosten', () => {
    expect(ok({})).toBe(true);
    expect(ok({ use: { item: 'Bogen' } })).toBe(true);
    expect(ok({ use: { item: 'Strahl', slot: 2 } })).toBe(false);
    expect(ok({ expression: '2d6' })).toBe(false);
    expect(isMobRoll([damage], 0)).toBe(false);
  });
});
