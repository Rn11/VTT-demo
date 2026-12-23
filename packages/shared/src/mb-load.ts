import { mbGiftRule } from './mb-gifts';
import { isMb, mbNumber } from './mb-rules';
import type { Character, SheetItem } from './types';

/**
 * Tragkraft in Mörk Borg: Stärke + 8 gewöhnliche Dinge. Darüber sind Proben auf Stärke und
 * Gewandtheit (auch Nahkampf und Abwehr) um 2 schwerer; mehr als das Doppelte trägt niemand.
 * Getragene Rüstung und Schild stehen in eigenen Feldern und zählen nicht, Behälter ebenso wenig.
 */

const LOAD_BASE = 8;
export const MB_LOAD_PENALTY = 2;
const CONTAINER = /\bsack\b|jutesack|rucksack|backpack|tragekiepe|pannier/i;
/** Trägt selbst: zählt nicht mit und nimmt zehn Dinge ab. */
const HAULER = /\besel\b|donkey|maultier|\bmule\b|schubkarre|wheelbarrow/i;
const HAULER_LOAD = 10;
/** Kleinkram: So viele Stück zählen als ein Ding. */
const STACKS: readonly (readonly [RegExp, number])[] = [
  [/pfeil|bolzen|arrow|\bbolts?\b/i, 20],
  [/\bbrot\b|ration|dry bread|fackel|torch/i, 4],
];

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

function itemLoad(it: SheetItem): number {
  if (it.kind !== 'item' || it.qty <= 0 || CONTAINER.test(it.name) || HAULER.test(it.name))
    return 0;
  return Math.ceil(it.qty / (STACKS.find(([re]) => re.test(it.name))?.[1] ?? 1));
}

export interface MbLoad {
  used: number;
  max: number;
  over: boolean;
  /** Mehr als das Doppelte: So kommt niemand vom Fleck. */
  stuck: boolean;
}

/** Last und Tragkraft; null = anderes Regelwerk. */
export function mbLoad(c: Sheet): MbLoad | null {
  if (!isMb(c)) return null;
  const helped = c.items.reduce(
    (n, it) =>
      it.qty <= 0
        ? n
        : n +
          (mbGiftRule(c, it).carries ??
            (it.kind === 'item' && HAULER.test(it.name) ? HAULER_LOAD : 0)),
    0,
  );
  const max = Math.max(0, LOAD_BASE + mbNumber(c, 'strength')) + helped;
  const used = c.items.reduce((n, it) => n + itemLoad(it), 0);
  return { used, max, over: used > max, stuck: used > max * 2 };
}

/** Aufschlag auf die DR von Stärke und Gewandtheit. */
export const mbLoadPenalty = (c: Sheet): number => (mbLoad(c)?.over ? MB_LOAD_PENALTY : 0);
