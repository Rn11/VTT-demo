import { describe, expect, it } from 'vitest';
import {
  checkRoll,
  describeTerm,
  earnsTick,
  formatTerm,
  improve,
  lowerRoll,
  packImprovements,
  parseDice,
  percentOptions,
  pushRoll,
  rollDice,
  unpackImprovements,
  type RollResult,
  type Rng,
} from '../src';

/** Würfel in fester Reihenfolge. */
const dice = (...values: number[]): Rng => {
  const queue = [...values];
  return () => {
    const next = queue.shift();
    if (next === undefined) throw new Error('keine Würfel mehr');
    return next;
  };
};
const rolled = (total: number, field = 'spot', expression = 'd100'): RollResult => ({
  ...rollDice(expression, expression === 'd100' ? () => total : () => 10),
  total,
  percent: { field },
});
const sheet = (values: Record<string, number | boolean>, templateId = 'coc7') => ({
  templateId,
  values,
  items: [],
});

describe('Bonus- und Strafwürfel', () => {
  it('Bonus zählt den niedrigsten, Strafe den höchsten Zehner mit demselben Einer', () => {
    const bonus = rollDice('W100b1', dice(4, 7, 2));
    expect(bonus.total).toBe(24);
    expect(bonus.terms[0]).toMatchObject({
      rolls: [
        { value: 74, kept: false },
        { value: 24, kept: true },
      ],
    });
    expect(rollDice('d100p2', dice(4, 7, 2, 9)).total).toBe(94);
  });

  it('00 und 0 ergeben 100', () => {
    expect(rollDice('d100b1', dice(10, 10, 4)).total).toBe(40);
    expect(rollDice('d100p1', dice(10, 10, 4)).total).toBe(100);
  });

  it('nur am einzelnen W100 und ohne weitere Regeln', () => {
    for (const bad of ['d20b1', '2d100b1', 'd100b3', 'd100b0', 'd100b1!', 'd100kh1b1'])
      expect(() => parseDice(bad), bad).toThrow();
    const [term] = parseDice('d100p2');
    expect(formatTerm(term!, true)).toBe('1d100p2');
    expect(term!.type === 'dice' && describeTerm(term!)).toContain('2 Strafwürfel');
  });

  it('gilt für CoC-Felder, nicht für Stabilität oder Delta Green', () => {
    const c = sheet({ spot: 50, san: 60 });
    expect(checkRoll('2014', c, 'spot', 'normal', 1)).toEqual({ expression: 'd100b1', target: 50 });
    expect(checkRoll('2014', c, 'spot', 'normal', -2)!.expression).toBe('d100p2');
    expect(checkRoll('2014', c, 'san', 'normal', 1)!.expression).toBe('d100');
    expect(
      checkRoll('2014', sheet({ search: 40 }, 'deltagreen'), 'search', 'normal', 1)!.expression,
    ).toBe('d100');
  });
});

describe('Steigerungshaken', () => {
  it('CoC: Erfolg einer Fertigkeit ohne Bonuswürfel und Glück', () => {
    expect(earnsTick('coc7', 'spot', rolled(50), 50)).toBe(true);
    expect(earnsTick('coc7', 'spot', rolled(51), 50)).toBe(false);
    expect(earnsTick('coc7', 'dex', rolled(10, 'dex'), 50)).toBe(false);
    expect(earnsTick('coc7', 'spot', rolled(20, 'spot', 'd100b1'), 50)).toBe(false);
    expect(earnsTick('coc7', 'spot', rolled(20, 'spot', 'd100p1'), 50)).toBe(true);
    expect(earnsTick('coc7', 'spot', lowerRoll(rolled(60), { field: 'spot' }, 10), 50)).toBe(false);
  });

  it('Delta Green: Fehlschlag', () => {
    expect(earnsTick('deltagreen', 'search', rolled(41, 'search'), 40)).toBe(true);
    expect(earnsTick('deltagreen', 'search', rolled(40, 'search'), 40)).toBe(false);
    expect(earnsTick('dnd5e', 'stealth', rolled(41, 'stealth'), 40)).toBe(false);
  });
});

describe('Forcieren und Glück', () => {
  const c = sheet({ luck: 40 });

  it('bietet nach Fehlschlag Forcieren und bezahlbare Erfolgsgrade', () => {
    expect(percentOptions(c, rolled(60), 50)).toEqual({
      push: true,
      luck: [
        { level: 'regular', cost: 10 },
        { level: 'hard', cost: 35 },
      ],
    });
    expect(percentOptions(c, rolled(30), 50)).toEqual({
      push: false,
      luck: [
        { level: 'hard', cost: 5 },
        { level: 'extreme', cost: 20 },
      ],
    });
  });

  it('nichts bei Patzer, Stabilität, Glückswurf, schon geändertem Wurf oder anderem System', () => {
    const none = { push: false, luck: [] };
    expect(percentOptions(c, rolled(100), 50)).toEqual(none);
    expect(percentOptions(c, rolled(60, 'san'), 50)).toEqual(none);
    expect(percentOptions(c, rolled(60, 'luck'), 50)).toEqual(none);
    expect(
      percentOptions(
        c,
        pushRoll(rolled(60), { field: 'spot' }, () => 70),
        50,
      ),
    ).toEqual(none);
    expect(percentOptions(sheet({ luck: 40 }, 'deltagreen'), rolled(60), 50)).toEqual(none);
    // Kampf: kein Forcieren, Glück schon.
    expect(percentOptions(c, rolled(60, 'brawl'), 50)).toMatchObject({ push: false });
    expect(percentOptions(c, rolled(60, 'brawl'), 50).luck).toHaveLength(2);
  });

  it('forcierter Wurf behält die alten Würfel sichtbar', () => {
    const again = pushRoll(rolled(60), { field: 'spot' }, () => 12);
    expect(again.total).toBe(12);
    expect(again.percent).toEqual({ field: 'spot', pushed: true });
    expect(again.terms[0]).toMatchObject({
      rolls: [
        { value: 60, kept: false, rerolled: true },
        { value: 12, kept: true },
      ],
    });
  });
});

describe('Steigerungsphase', () => {
  it('CoC: Wurf über dem Wert steigert, 90 % bringt Stabilität, Glück erholt sich', () => {
    const c = sheet({
      spot: 85,
      tick_spot: true,
      listen: 40,
      tick_listen: true,
      luck: 50,
      san: 60,
    });
    // spot: 96 → +8; listen: 40 → nichts; Stabilität 3+4; Glück: 51 → +5.
    const r = improve(c, dice(96, 8, 40, 3, 4, 51, 5))!;
    // Angezeigt werden Fertigkeiten, Glück, Stabilität.
    expect(r.changes).toEqual([
      { field: 'spot', from: 85, to: 93 },
      { field: 'listen', from: 40, to: 40 },
      { field: 'luck', from: 50, to: 55 },
      { field: 'san', from: 60, to: 67 },
    ]);
    expect(r.values).toMatchObject({ spot: 93, luck: 55, san: 67, tick_spot: false });
    expect(r.values['tick_listen']).toBe(false);
  });

  it('Werte bleiben bei höchstens 99', () => {
    expect(improve(sheet({ spot: 95, tick_spot: true }), dice(96, 10))!.values['spot']).toBe(99);
    expect(improve(sheet({ luck: 99 }), dice(100, 10))!.values['luck']).toBe(99);
  });

  it('Delta Green: jeder Haken bringt 1W4, ohne Haken nichts', () => {
    expect(
      improve(sheet({ search: 40, tick_search: true }, 'deltagreen'), dice(3))!.changes,
    ).toEqual([{ field: 'search', from: 40, to: 43 }]);
    expect(improve(sheet({ search: 40, san: 50 }, 'deltagreen'), dice())).toBeNull();
    expect(improve(sheet({ tick_stealth: true }, 'dnd5e'), dice())).toBeNull();
  });

  it('Änderungen überstehen Ein- und Auspacken', () => {
    const list = [{ field: 'listen', from: 40, to: 47 }];
    expect(unpackImprovements('coc7', packImprovements(list))).toEqual([
      { ...list[0], label: 'Horchen' },
    ]);
    expect(unpackImprovements('coc7', 'quatsch:1:2')).toEqual([]);
  });
});
