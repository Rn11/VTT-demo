import { attackD20, critExpression } from './attack';
import {
  DiceError,
  MAX_EXPLOSIONS,
  parseDice,
  rollDice,
  type DiceTerm,
  type RollResult,
  type Rng,
} from './dice';
import type { ClientMessage } from './protocol';

/**
 * Echte Würfel: Wer am Tisch selbst würfelt, trägt die Augen der einzelnen Würfel ein (Recht
 * `ownDice`). Der Server nennt den Ausdruck (`dice.ask`), der Client fragt die Augen ab, der Server
 * prüft Anzahl und Bereich und rechnet alles Weitere. Beide Seiten zählen mit `handDice`.
 */

/** Würfe, für die Spieler Augen eintragen können. */
export const HAND_TYPES = [
  'dice.roll',
  'spell.cast',
  'spell.check',
  'scroll.read',
  'save.roll',
  'check.roll',
  'combat.roll',
  'death.save',
  'death.stabilize',
  'aid.treat',
  'mb.attack',
  'mb.defend',
] as const satisfies readonly ClientMessage['type'][];
export type HandMessage = Extract<ClientMessage, { type: (typeof HAND_TYPES)[number] }>;

export const isHandMessage = (msg: ClientMessage): msg is HandMessage =>
  (HAND_TYPES as readonly string[]).includes(msg.type);

/** Mehr Würfel auf einmal trägt niemand ein: Dann würfelt der Server. */
export const HAND_MAX_DICE = 40;

export interface HandPart {
  /** `damage` nach `attack`: bei einer natürlichen 20 doppelte Würfel. */
  part: 'roll' | 'attack' | 'damage';
  expression: string;
}

export interface HandDie {
  /** Gleich, solange sich davor nichts ändert: trägt die Eingabe im Client. */
  key: string;
  part: HandPart['part'];
  sides: number;
  /** W100 mit Bonus- oder Strafwürfel: Einer und Zehner getrennt (10 = 0). */
  digit?: 'unit' | 'tens';
  /** Folgt aus dem Würfel davor. */
  extra?: 'reroll' | 'explode';
}

/** Augen zu einem Würfel; `undefined` = noch offen. Wird je Würfel genau einmal gefragt. */
export type HandValue = (key: string) => number | undefined;

/** Schaden bei natürlicher 20: doppelte Würfel (zu viele Würfel = normaler Schaden). */
function critOf(expression: string): string {
  try {
    const crit = critExpression(expression);
    parseDice(crit);
    return crit;
  } catch (err) {
    if (err instanceof DiceError) return expression;
    throw err;
  }
}

function termDice(
  t: DiceTerm,
  key: string,
  ask: (die: Omit<HandDie, 'part'>) => number | undefined,
  mayExplode: () => boolean,
): void {
  if (t.tens) {
    ask({ key: `${key}.unit`, sides: 10, digit: 'unit' });
    for (let i = 0; i <= t.tens.count; i++)
      ask({ key: `${key}.tens${i}`, sides: 10, digit: 'tens' });
    return;
  }
  const { sides } = t;
  for (let i = 0; i < t.count; i++) {
    const at = `${key}.${i}`;
    let value = ask({ key: at, sides });
    if (t.reroll !== undefined && value !== undefined && value <= t.reroll)
      value = ask({ key: `${at}r`, sides, extra: 'reroll' });
    for (let n = 1; t.explode && value === sides && mayExplode(); n++)
      value = ask({ key: `${at}x${n}`, sides, extra: 'explode' });
  }
}

/** Natürliche 20 im gerade eingetragenen Angriff? */
function isNat20(expression: string, values: readonly (number | undefined)[]): boolean {
  if (values.some((v) => v === undefined)) return false;
  let i = 0;
  return attackD20(rollDice(expression, () => values[i++] ?? 1)) === 20;
}

/**
 * Welche Würfel braucht der Wurf, in der Folge, in der `rollDice` sie wirft? Wiederwurf, Explodieren
 * und kritischer Schaden kommen dazu, sobald die Augen davor feststehen.
 */
export function handDice(parts: readonly HandPart[], valueOf: HandValue): HandDie[] {
  const dice: HandDie[] = [];
  let crit = false;
  parts.forEach(({ part, expression }, p) => {
    const values: (number | undefined)[] = [];
    let explosions = 0;
    const ask = (die: Omit<HandDie, 'part'>) => {
      dice.push({ ...die, part });
      const value = valueOf(die.key);
      values.push(value);
      return value;
    };
    parseDice(part === 'damage' && crit ? critOf(expression) : expression).forEach((t, i) => {
      if (t.type === 'dice') termDice(t, `${p}.${i}`, ask, () => explosions++ < MAX_EXPLOSIONS);
    });
    if (part === 'attack') crit = isNat20(expression, values);
  });
  return dice;
}

/** Trägt man das von Hand ein? Nicht bei festen Werten oder zu vielen Würfeln. */
export function handAsks(parts: readonly HandPart[]): boolean {
  const n = handDice(parts, () => undefined).length;
  return n > 0 && n <= HAND_MAX_DICE;
}

/** Eingetragene Augen zu ihren Würfeln; null, wenn Anzahl oder Bereich nicht passt. */
export function readHand(
  parts: readonly HandPart[],
  values: readonly number[],
): { part: HandPart['part']; sides: number; value: number }[] | null {
  let i = 0;
  const dice = handDice(parts, () => values[i++]);
  if (dice.length !== values.length) return null;
  const read = dice.map(({ part, sides }, n) => ({ part, sides, value: values[n]! }));
  return read.every((d) => Number.isInteger(d.value) && d.value >= 1 && d.value <= d.sides)
    ? read
    : null;
}

/**
 * Würfelquelle aus eingetragenen Augen: je Würfelart der Reihe nach. Was darüber hinausgeht
 * (Mal des Jägers, kritisch aus nächster Nähe), wirft `rng`.
 */
export function handRng(dice: readonly { sides: number; value: number }[], rng: Rng): Rng {
  const left = [...dice];
  return (sides) => {
    const at = left.findIndex((d) => d.sides === sides);
    return at < 0 ? rng(sides) : left.splice(at, 1)[0]!.value;
  };
}

export const byHand = (roll: RollResult): RollResult => ({ ...roll, hand: true });
