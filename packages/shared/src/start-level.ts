import { computeAc } from './armor';
import type { BuiltCharacter } from './chargen';
import { rulesOf, type Edition } from './edition';
import { averageRoll, hpGain, planLevelUp, type HitDie, type LevelUpPlan } from './levelup';
import { applyLevelUp, type LevelRules } from './levelup-apply';
import { DND_LEVEL_XP } from './rewards';
import { fieldNumber } from './sheets';
import type { LevelChoice } from './start-level-schema';
import type { Character } from './types';
import { characterLevel } from './upcast';

export * from './start-level-schema';

/**
 * Höher einsteigen: Der Bogen der Stufe 1 steigt mit den Entscheidungen aller Stufen am Stück auf.
 * Der Client zeigt damit die Vorschau (Durchschnitt), der Server würfelt und speichert.
 */

const TEMPLATE = 'dnd5e';

/** Startvermögen über der normalen Ausrüstung; `items` = Vorschlag für die Spielleitung. */
export interface StartWealth {
  gold: number;
  /** Würfel für weiteres Gold und dessen Faktor. */
  dice: { expression: string; times: number } | null;
  items: { common: number; uncommon: number; rare: number; veryRare: number };
}

const NO_ITEMS = { common: 0, uncommon: 0, rare: 0, veryRare: 0 };
const D10 = '1d10';

/** SRD 5.2.1, „Starting Equipment at Higher Levels“ (ab Stufe), höchste zuerst. */
const START_WEALTH: readonly (readonly [number, StartWealth])[] = [
  [
    17,
    {
      gold: 20_000,
      dice: { expression: D10, times: 250 },
      items: { common: 2, uncommon: 4, rare: 3, veryRare: 1 },
    },
  ],
  [
    11,
    {
      gold: 5000,
      dice: { expression: D10, times: 250 },
      items: { common: 2, uncommon: 3, rare: 1, veryRare: 0 },
    },
  ],
  [
    5,
    {
      gold: 500,
      dice: { expression: D10, times: 25 },
      items: { ...NO_ITEMS, common: 1, uncommon: 1 },
    },
  ],
  [2, { gold: 0, dice: null, items: { ...NO_ITEMS, common: 1 } }],
];

/** Startvermögen einer Stufe; null = Stufe 1 oder das SRD nennt nichts (5.1). */
export const startWealth = (edition: Edition, level: number): StartWealth | null =>
  rulesOf(edition).startWealth ? (START_WEALTH.find(([from]) => level >= from)?.[1] ?? null) : null;

/** Stufe der Gruppe (Median, bei Gleichstand die niedrigere); null = noch niemand da. */
export function partyLevel(
  characters: readonly Pick<Character, 'ownerPlayerId' | 'templateId' | 'values'>[],
  templateId: string,
): number | null {
  const levels = characters
    .filter((c) => c.ownerPlayerId !== null && c.templateId === templateId)
    .map((c) => characterLevel(c.values))
    .sort((a, b) => a - b);
  return levels[Math.floor((levels.length - 1) / 2)] ?? null;
}

export interface RaisedCharacter extends BuiltCharacter {
  /** Trefferwürfel je Stufe über 1. */
  dice: HitDie[];
}

/** TP-Zuwachs einer Stufe aus dem Würfel (oder Durchschnitt). */
export const levelHp = (plan: LevelUpPlan, base: number): number =>
  hpGain(base, plan.conMod) + plan.hpBonus;

/** Ein fertiger, ausgeruhter Bogen: volle TP. */
const rested = (values: Character['values']): Character['values'] => ({
  ...values,
  hp: fieldNumber(values['hpMax']) ?? 0,
});

/**
 * Alle Aufstiege nacheinander (`LevelUpError`, wenn eine Wahl nicht passt). `rolled` = Augen je
 * Stufe, sonst Durchschnitt; `gold` kommt zum Startgeld dazu.
 */
export function raiseCharacter(
  built: BuiltCharacter,
  levels: readonly LevelChoice[],
  rules: LevelRules,
  { rolled, gold = 0 }: { rolled?: readonly number[]; gold?: number } = {},
): RaisedCharacter {
  const dice: HitDie[] = [];
  let sheet = { templateId: TEMPLATE, ...built };
  levels.forEach((choice, i) => {
    const plan = planLevelUp(sheet, choice, rules.lang, rules.edition, rules.book);
    const hp = levelHp(plan, rolled?.[i] ?? averageRoll(plan.die));
    dice.push(plan.die);
    sheet = { templateId: TEMPLATE, ...applyLevelUp(sheet, plan, hp, rules) };
  });
  return { ...finishRaised(sheet, gold), dice };
}

/** Abschluss: EP der Stufe, volle TP, Startgeld, RK. */
export function finishRaised({ values, items }: BuiltCharacter, gold: number): BuiltCharacter {
  const level = characterLevel(values);
  const done = {
    ...rested(values),
    xp: DND_LEVEL_XP[level - 1] ?? 0,
    gold: (fieldNumber(values['gold']) ?? 0) + gold,
  };
  return { values: { ...done, ac: computeAc({ values: done, items }).ac }, items };
}
