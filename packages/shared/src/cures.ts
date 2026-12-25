import { z } from 'zod';
import { spellBaseName } from './buffs';
import { rulesOf, type Edition } from './edition';
import { exhaustionLevel } from './exhaustion';
import type { Character, Condition } from './types';

/**
 * Zauber, die Zustände beenden (D&D 5e): Schwache Genesung nimmt einen von mehreren, Vollständige
 * Genesung eine Stufe Erschöpfung oder eine Bezauberung; Heilung und Massen-Heilung nehmen neben
 * den Wunden, was ihr Regelstand nennt. Was der Bogen nicht kennt (taub, versteinert, Krankheiten,
 * Flüche), sagt weiterhin der Tisch an.
 */

export const CURE_PICKS = ['blinded', 'paralyzed', 'poisoned', 'charmed', 'exhaustion'] as const;
export type CurePick = (typeof CURE_PICKS)[number];

const CURES: readonly { name: RegExp; picks: readonly CurePick[] }[] = [
  {
    name: /^(?:schwache genesung|lesser restoration)$/,
    picks: ['blinded', 'paralyzed', 'poisoned'],
  },
  {
    name: /^(?:vollständige genesung|greater restoration)$/,
    picks: ['exhaustion', 'charmed'],
  },
];

/** Was der Zauber beenden kann; null = keiner dieser Zauber. */
export function curesOf(name: string): readonly CurePick[] | null {
  const n = spellBaseName(name);
  return CURES.find((c) => c.name.test(n))?.picks ?? null;
}

/** Was davon das Ziel gerade plagt. */
export const curable = (
  picks: readonly CurePick[],
  conditions: readonly Condition[],
  values: Character['values'] | undefined,
): CurePick[] =>
  picks.filter((p) =>
    p === 'exhaustion' ? exhaustionLevel(values ?? {}) > 0 : conditions.includes(p),
  );

const HEAL = /^(?:massen-)?heilung$|^(?:mass )?heal$/;
/** Zustände, die Heilung und Massen-Heilung beenden; leer = anderer Zauber. */
export const healEnds = (edition: Edition, name: string): readonly Condition[] =>
  HEAL.test(spellBaseName(name)) ? rulesOf(edition).healEnds : [];

export const curePickSchema = z.enum(CURE_PICKS);
