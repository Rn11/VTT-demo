import { ruleLevel } from './class-features';
import { CUNNING_STRIKES, type CunningStrike } from './cunning-keys';
import { rulesOf, type Edition } from './edition';
import type { SaveAbility, SaveEffect, SaveResult } from './save';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Raffinierter Schlag (Schurke, SRD 5.2.1): Würfel des Hinterhältigen Angriffs gegen Wirkungen
 * tauschen. Ausführung: server/cunningStrike.ts.
 */

export { CUNNING_STRIKES, type CunningStrike };

export interface CunningRule {
  /** Kosten in Würfeln (W6). */
  cost: number;
  level: number;
  save?: { ability: SaveAbility } & SaveEffect & Pick<SaveResult, 'daze' | 'fragile'>;
}

/** Zustand zählt zu Beginn der Züge des Ziels herunter: 2 deckt seinen nächsten Zug ab. */
const NEXT_TURN = 2;
const MINUTE = 10;

export const CUNNING_RULES: Readonly<Record<CunningStrike, CunningRule>> = {
  poison: {
    cost: 1,
    level: 5,
    save: { ability: 'con', condition: 'poisoned', rounds: MINUTE, repeat: true },
  },
  trip: { cost: 1, level: 5, save: { ability: 'dex', condition: 'prone' } },
  withdraw: { cost: 1, level: 5 },
  daze: { cost: 2, level: 14, save: { ability: 'con', daze: true } },
  knockOut: {
    cost: 6,
    level: 14,
    save: {
      ability: 'con',
      condition: 'unconscious',
      rounds: MINUTE,
      repeat: true,
      fragile: true,
    },
  },
  obscure: {
    cost: 3,
    level: 14,
    save: { ability: 'dex', condition: 'blinded', rounds: NEXT_TURN },
  },
};

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Wirkungen, die der Schurke kennt und mit `dice` Würfeln bezahlen kann. */
export function cunningOptions(edition: Edition, c: Sheet, dice: number): CunningStrike[] {
  if (!rulesOf(edition).cunningStrike) return [];
  const level = ruleLevel(c, 'cunningStrike');
  return CUNNING_STRIKES.filter(
    (k) => level >= CUNNING_RULES[k].level && CUNNING_RULES[k].cost <= dice,
  );
}

/** Höchstzahl Wirkungen an einem Treffer (Verbesserter Raffinierter Schlag ab 11). */
export const cunningMax = (c: Sheet): number => (ruleLevel(c, 'cunningStrike') >= 11 ? 2 : 1);

export const cunningCost = (list: readonly CunningStrike[]): number =>
  list.reduce((n, k) => n + CUNNING_RULES[k].cost, 0);

/** SG 8 + Übungsbonus + Geschicklichkeit. */
export const cunningDc = (c: Pick<Character, 'values'>): number =>
  8 + (fieldNumber(c.values['prof']) ?? 0) + abilityModifier(fieldNumber(c.values['dex']) ?? 10);
