import { describe, expect, it } from 'vitest';
import {
  answerAsk,
  askForDice,
  handForm,
  partLabel,
  queueAsk,
  useGmDice,
  type DiceAsk,
} from '../src/lib/handDice';

const ask = (over: Partial<DiceAsk> = {}): DiceAsk => ({
  type: 'dice.ask',
  msg: { type: 'dice.roll', expression: 'd20' },
  parts: [{ part: 'roll', expression: 'd20' }],
  ...over,
});

describe('Eingabe echter Würfel', () => {
  it('erst vollständig und im Bereich gibt es Augen', () => {
    const parts: DiceAsk['parts'] = [{ part: 'roll', expression: '2d6+3' }];
    expect(handForm(parts, {}).values).toBeNull();
    expect(handForm(parts, { '0.0.0': '4' }).values).toBeNull();
    expect(handForm(parts, { '0.0.0': '4', '0.0.1': '7' }).values).toBeNull();
    expect(handForm(parts, { '0.0.0': '4', '0.0.1': '6' }).values).toEqual([4, 6]);
  });

  it('deckt Wiederwurf, Explodieren und kritischen Schaden der Reihe nach auf', () => {
    const explode: DiceAsk['parts'] = [{ part: 'roll', expression: '1d6!' }];
    expect(handForm(explode, { '0.0.0': '6', '0.0.0x1': '6' }).dice).toHaveLength(3);
    const attack: DiceAsk['parts'] = [
      { part: 'attack', expression: '1d20+5' },
      { part: 'damage', expression: '1d8+3' },
    ];
    expect(handForm(attack, { '0.0.0': '12' }).dice).toHaveLength(2);
    expect(handForm(attack, { '0.0.0': '20', '1.0.0': '8' }).dice).toHaveLength(3);
    expect(handForm(attack, { '0.0.0': '20', '1.0.0': '8', '1.0.1': '2' }).values).toEqual([
      20, 8, 2,
    ]);
  });

  it('Prozentwürfel: 00 ist 100, Ziffern einzeln', () => {
    const d100: DiceAsk['parts'] = [{ part: 'roll', expression: 'd100' }];
    expect(handForm(d100, { '0.0.0': '00' }).values).toEqual([100]);
    const bonus: DiceAsk['parts'] = [{ part: 'roll', expression: 'd100b1' }];
    const input = { '0.0.unit': '0', '0.0.tens0': '00', '0.0.tens1': '30' };
    expect(handForm(bonus, input).values).toEqual([10, 10, 3]);
    expect(handForm(bonus, { ...input, '0.0.tens1': '35' }).values).toBeNull();
  });

  it('Doppelklick fragt nur einmal, die Antwort ist derselbe Wurf mit Augen', () => {
    const one = queueAsk([], ask());
    expect(queueAsk(one, ask())).toHaveLength(1);
    expect(queueAsk(one, ask({ msg: { type: 'death.save', as: 'c' } }))).toHaveLength(2);
    expect(answerAsk(ask(), [7])).toEqual({ type: 'dice.roll', expression: 'd20', hand: [7] });
    expect(answerAsk(ask(), 'server')).toMatchObject({ hand: 'server' });
  });
});

describe('Würfe der Spielleitung', () => {
  it('fragt nur mit Schalter und nur bei Würfen', () => {
    const roll = { type: 'dice.roll', expression: 'd20' } as const;
    expect(askForDice(roll, true)).toEqual(roll);
    useGmDice.getState().set(true);
    expect(askForDice(roll, true)).toEqual({ ...roll, hand: 'ask' });
    expect(askForDice(roll, false)).toEqual(roll);
    expect(askForDice({ ...roll, hand: 'server' }, true)).toEqual({ ...roll, hand: 'server' });
    expect(askForDice({ type: 'combat.start' }, true)).toEqual({ type: 'combat.start' });
    useGmDice.getState().set(false);
  });

  it('nummeriert mehrere Schüsse', () => {
    const parts: DiceAsk['parts'] = [
      { part: 'attack', expression: 'd100' },
      { part: 'damage', expression: '1d10' },
      { part: 'attack', expression: 'd100' },
    ];
    expect(partLabel(parts, 2, 'Angriff')).toBe('Angriff 2');
    expect(partLabel(parts, 1, 'Schaden')).toBe('Schaden');
  });
});
