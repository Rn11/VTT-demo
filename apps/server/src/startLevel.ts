import {
  LevelUpError,
  SHEET_ITEMS_MAX,
  characterLevel,
  raiseCharacter,
  rollDice,
  startWealth,
  type BuiltCharacter,
  type ClientMessage,
  type HandPart,
  type LevelRules,
  type Rng,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { partRng, type Hand } from './handDice';

/**
 * Höher einsteigen (D&D 5e): Der Bogen der Stufe 1 steigt mit allen Entscheidungen am Stück auf. TP
 * (auf Wunsch gewürfelt) und Startgold fallen hier; wer echte Würfel nutzt, trägt alle Augen auf
 * einmal ein.
 */

type BuildMessage = Extract<ClientMessage, { type: 'character.build' | 'character.build2024' }>;

export interface Raised {
  built: BuiltCharacter;
  /** Meldung fürs Protokoll; null = Stufe 1. */
  log: Omit<NewMessage, 'hidden'> | null;
}

export function raiseBuilt(
  built: BuiltCharacter,
  msg: BuildMessage,
  rules: LevelRules,
  { rng, hand }: { rng: Rng; hand: Hand | undefined },
): Raised {
  const levels = msg.levels ?? [];
  if (!levels.length) return { built, log: null };
  try {
    // Erst mit Durchschnitt: prüft jede Wahl und nennt die Trefferwürfel.
    const average = raiseCharacter(built, levels, rules);
    if (average.items.length > SHEET_ITEMS_MAX) throw new ActionError('sheetTooLarge');
    const level = characterLevel(average.values);
    const wealth = startWealth(rules.edition, level);
    const rolls = msg.levelHp === 'roll';
    const parts: HandPart[] = [
      ...(rolls ? average.dice.map((d) => `1d${d}`) : []),
      ...(wealth?.dice ? [wealth.dice.expression] : []),
    ].map((expression) => ({ part: 'roll', expression }));
    const own = parts.length ? (hand?.take(parts, msg.name.trim()) ?? null) : null;
    const thrown = parts.map((p, i) => rollDice(p.expression, partRng(own, i, rng)).total);
    const eyes = rolls ? thrown.slice(0, average.dice.length) : undefined;
    const gold = wealth?.dice
      ? wealth.gold + thrown.at(-1)! * wealth.dice.times
      : (wealth?.gold ?? 0);
    const { values, items } = raiseCharacter(built, levels, rules, {
      gold,
      ...(eyes ? { rolled: eyes } : {}),
    });
    const params = {
      name: msg.name.trim(),
      level: String(level),
      hp: String(values['hpMax']),
      gold: String(values['gold']),
      detail: eyes ? ` (${rules.lang === 'en' ? 'rolled' : 'gewürfelt'}: ${eyes.join(', ')})` : '',
    };
    return {
      built: { values, items },
      log: {
        kind: 'system',
        text: `${params.name} beginnt auf Stufe ${params.level}: ${params.hp} TP${params.detail}, ${params.gold} Gold.`,
        i18n: { key: 'logStartLevel', params },
        roll: null,
        characterName: null,
        target: null,
      },
    };
  } catch (err) {
    if (err instanceof LevelUpError) throw new ActionError(err.code);
    throw err;
  }
}
