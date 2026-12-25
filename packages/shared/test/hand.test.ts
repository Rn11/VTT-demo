import { describe, expect, it } from 'vitest';
import {
  HAND_MAX_DICE,
  clientMessage,
  handAsks,
  handDice,
  handRng,
  percentHand,
  parseDice,
  readHand,
  rerollD20,
  rollDice,
  byHand,
  type HandPart,
} from '../src';

const roll = (expression: string): HandPart[] => [{ part: 'roll', expression }];
const none = () => undefined;
/** Quelle, die nie drankommen darf. */
const never = (): number => {
  throw new Error('Server darf hier nicht würfeln');
};

describe('Echte Würfel', () => {
  it('fragt jeden Würfel einzeln, feste Zahlen nicht', () => {
    expect(handDice(roll('2d6+1d4+3'), none).map((d) => d.sides)).toEqual([6, 6, 4]);
    expect(handAsks(roll('7'))).toBe(false);
    expect(handAsks(roll(`${HAND_MAX_DICE}d6`))).toBe(true);
    expect(handAsks(roll(`${HAND_MAX_DICE + 1}d6`))).toBe(false);
  });

  it('prüft Anzahl und Bereich', () => {
    expect(readHand(roll('2d6'), [6, 1])).toHaveLength(2);
    for (const bad of [[], [3], [3, 4, 5], [0, 3], [7, 3], [1.5, 2]])
      expect(readHand(roll('2d6'), bad), String(bad)).toBeNull();
  });

  it('Wiederwurf und Explodieren fordern den nächsten Würfel erst, wenn er fällig ist', () => {
    expect(readHand(roll('2d6r1'), [1, 4, 3])).toHaveLength(3);
    expect(readHand(roll('2d6r1'), [2, 4, 3])).toBeNull();
    expect(readHand(roll('1d6!'), [6, 6, 2])).toHaveLength(3);
    expect(readHand(roll('1d6!'), [6])).toBeNull();
  });

  it('W100 mit Bonuswürfel: Einer und Zehner getrennt', () => {
    const dice = handDice(roll('d100b1'), none);
    expect(dice.map((d) => d.digit)).toEqual(['unit', 'tens', 'tens']);
    const own = readHand(roll('d100b1'), [5, 7, 2])!;
    expect(rollDice('d100b1', handRng(own, never)).total).toBe(25);
  });

  it('dieselben Augen ergeben genau die Würfel von rollDice', () => {
    for (const expression of ['2d20kh1+5+1d4', '3d6!r1-1d8', '(1d8+3)*2', '6d10>=8', 'd100p2']) {
      const thrown: number[] = [];
      let n = 0;
      const first = rollDice(expression, (sides) => {
        const v = [sides, 1, 3][n++ % 3]!;
        thrown.push(v);
        return v;
      });
      const own = readHand(roll(expression), thrown);
      expect(own, expression).not.toBeNull();
      expect(rollDice(expression, handRng(own!, never))).toEqual(first);
    }
  });

  it('natürliche 20 verdoppelt die Schadenswürfel, aber nur beim Angriff', () => {
    const attack: HandPart[] = [
      { part: 'attack', expression: '2d20kh1+5' },
      { part: 'damage', expression: '1d8+1d6+3' },
    ];
    expect(readHand(attack, [20, 3, 8, 1, 6, 2])).toHaveLength(6);
    expect(readHand(attack, [19, 3, 8, 6])).toHaveLength(4);
    expect(readHand(attack, [19, 3, 8, 1, 6, 2])).toBeNull();
    // Nachteil: die 20 zählt nicht.
    const low: HandPart[] = [{ part: 'attack', expression: '2d20kl1' }, attack[1]!];
    expect(readHand(low, [20, 3, 8, 6])).toHaveLength(4);
  });

  it('überzählige Würfel wirft der Server, passend nach Würfelart', () => {
    const rng = handRng(
      [
        { sides: 8, value: 7 },
        { sides: 6, value: 5 },
      ],
      () => 1,
    );
    expect(rollDice('2d8+2d6', rng).total).toBe(7 + 1 + 5 + 1);
  });

  it('nach dem Wiederwurf durch den Server gilt der W20 nicht mehr als von Hand', () => {
    const own = byHand(rollDice('d20', () => 5));
    expect(rerollD20('2014', own, 'luck', () => 12)!.hand).toBeUndefined();
    expect(rerollD20('2014', own, 'inspiration', () => 2)!.hand).toBe(true);
  });

  it('Intelligenzprobe kommt erst dazu, wenn ein Verlust hoch genug ist', () => {
    const parts: HandPart[] = [
      { part: 'roll', expression: 'd100' },
      { part: 'lossPass', expression: '1' },
      { part: 'lossFail', expression: '1d10' },
      { part: 'grasp', expression: 'd100' },
    ];
    expect(handDice(parts, none)).toHaveLength(2);
    expect(readHand(parts, [50, 4])).toHaveLength(2);
    expect(readHand(parts, [50, 5])).toBeNull();
    expect(readHand(parts, [50, 5, 70])?.at(-1)).toEqual({ at: 3, sides: 100, value: 70 });
  });

  it('Wiederwurf mit eigenen Augen bleibt von Hand', () => {
    const old = rollDice('d20+3', () => 4);
    expect(rerollD20('2014', old, 'luck', () => 15, true)).toMatchObject({ total: 18, hand: true });
    // Inspiration (2014) behält den besseren: Der alte Wurf des Servers gilt weiter.
    expect(rerollD20('2014', old, 'inspiration', () => 2, true)!.hand).toBeUndefined();
  });

  it('Protokoll nimmt nur ganze Zahlen in vernünftiger Menge', () => {
    const msg = (hand: unknown) =>
      clientMessage.safeParse({ type: 'dice.roll', expression: 'd20', hand }).success;
    expect(msg('server')).toBe(true);
    expect(msg([20])).toBe(true);
    for (const bad of ['client', [0], [-1], [1.5], [1001], ['5'], Array(201).fill(1)])
      expect(msg(bad), JSON.stringify(bad).slice(0, 20)).toBe(false);
    expect(parseDice('d20')).toHaveLength(1);
  });
});

describe('Prozentwurf mit geänderten Bonus- oder Strafwürfeln', () => {
  const total = (thrown: number[], from: string, to: string, server = never) =>
    rollDice(to, handRng(percentHand(readHand(roll(from), thrown)!, to), server)).total;

  it('behält den gefallenen Wurf', () => {
    expect(total([34], 'd100', 'd100')).toBe(34);
    expect(total([34], 'd100', 'd100p1', () => 8)).toBe(84);
    expect(total([100], 'd100', 'd100b1', () => 10)).toBe(100);
    expect(total([5, 7, 2], 'd100b1', 'd100')).toBe(75);
    expect(total([10, 10, 2], 'd100b1', 'd100')).toBe(100);
  });
});
