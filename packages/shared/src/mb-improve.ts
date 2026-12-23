import { rollDice, type Rng } from './dice';
import { fieldNumber } from './sheets';
import { isMb, mbNumber, type MbAbility } from './mb-rules';
import type { Character } from './types';

/**
 * Verbessern nach dem Abenteuer (Mörk Borg): 6W10 gegen die höchsten TP, je Fähigkeit 1W6 und ein
 * Fund aus den Trümmern. Kann auch schlechter machen.
 */

const HP_TEST = '6d10';
const HP_DIE = 6;
const ABILITY_DIE = 6;
const ABILITY_MIN = -3;
const ABILITY_MAX = 6;
/** Bis hierhin wird man fast immer besser. */
const EASY_MAX = 1;
const FIND_DIE = 6;
const FIND_SILVER = 4;
const FIND_BLACK = 5;
const SILVER = '3d10';
const ABILITIES: readonly MbAbility[] = ['strength', 'agility', 'presence', 'toughness'];

export interface MbImproved {
  /** Nur geänderte Felder. */
  values: Character['values'];
  /** Zuwachs der höchsten TP. */
  hp: number;
  changes: Record<MbAbility, number>;
  silver: number;
  scroll: 'black' | 'white' | null;
}

/** Änderung einer Fähigkeit: 1W6 ab dem Wert macht besser, bis +1 misslingt nur die 1. */
export function mbAbilityChange(value: number, roll: number): number {
  const better = value <= EASY_MAX ? roll > 1 : roll >= value;
  const next = better
    ? Math.max(value, Math.min(ABILITY_MAX, value + 1))
    : Math.min(value, Math.max(ABILITY_MIN, value - 1));
  return next - value;
}

export function mbImprove(
  c: Pick<Character, 'templateId' | 'values'>,
  rng: Rng,
): MbImproved | null {
  if (!isMb(c)) return null;
  const max = fieldNumber(c.values['hpMax']);
  // Ohne eingetragene TP gibt es nichts zu steigern.
  const hp = max !== null && max > 0 && rollDice(HP_TEST, rng).total >= max ? rng(HP_DIE) : 0;
  const change = (k: MbAbility) => mbAbilityChange(mbNumber(c, k), rng(ABILITY_DIE));
  const changes = {
    strength: change('strength'),
    agility: change('agility'),
    presence: change('presence'),
    toughness: change('toughness'),
  };
  const find = rng(FIND_DIE);
  const silver = find === FIND_SILVER ? rollDice(SILVER, rng).total : 0;
  const scroll = find > FIND_BLACK ? 'white' : find === FIND_BLACK ? 'black' : null;
  return {
    values: {
      ...(hp ? { hpMax: max! + hp } : {}),
      ...Object.fromEntries(
        ABILITIES.filter((k) => changes[k]).map((k) => [k, mbNumber(c, k) + changes[k]]),
      ),
      ...(silver ? { silver: mbNumber(c, 'silver') + silver } : {}),
    },
    hp,
    changes,
    silver,
    scroll,
  };
}
