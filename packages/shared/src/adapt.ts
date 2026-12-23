import { hurtBonds } from './bonds';
import type { Rng } from './dice';
import type { SanityApplied } from './sanity';
import { fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Gewöhnung in Delta Green: Wer dreimal durch Gewalt bzw. Hilflosigkeit Stabilität verliert, ohne
 * daran zu zerbrechen, stumpft ab. Danach gelingt jeder solche Wurf; das kostet Charisma und
 * Bindungen (Gewalt) bzw. Willenskraft (Hilflosigkeit).
 */

export const STRESS_KINDS = ['violence', 'helplessness'] as const;
export type StressKind = (typeof STRESS_KINDS)[number];

export const ADAPT_KEY: Record<StressKind, string> = {
  violence: 'adaptViolence',
  helplessness: 'adaptHelpless',
};
export const ADAPT_MAX = 3;
const COST_DIE = 6;
/** Ein Wert sinkt durch Gewöhnung nie auf 0. */
const STAT_MIN = 1;

type Sheet = Pick<Character, 'templateId' | 'values'>;

export const adaptMarks = (c: Sheet, kind: StressKind): number =>
  c.templateId === 'deltagreen'
    ? Math.max(0, Math.min(ADAPT_MAX, Math.trunc(fieldNumber(c.values[ADAPT_KEY[kind]]) ?? 0)))
    : 0;

export const isAdapted = (c: Sheet, kind: StressKind | undefined): boolean =>
  !!kind && adaptMarks(c, kind) >= ADAPT_MAX;

export interface AdaptStep {
  values: Character['values'];
  /** Gerade abgestumpft: um so viel sinkt der Wert (und bei Gewalt jede Bindung). */
  cost?: number;
}

/** Nach einem Verlust: Haken dazu, bei Kurzschluss oder Bruchpunkt alle weg; null = nichts. */
export function adaptAfter(
  c: Sheet,
  kind: StressKind,
  { loss, notes }: Pick<SanityApplied, 'loss' | 'notes'>,
  rng: Rng,
): AdaptStep | null {
  const marks = adaptMarks(c, kind);
  if (c.templateId !== 'deltagreen' || loss <= 0 || marks >= ADAPT_MAX) return null;
  const key = ADAPT_KEY[kind];
  if (notes.length) return marks ? { values: { [key]: 0 } } : null;
  if (marks + 1 < ADAPT_MAX) return { values: { [key]: marks + 1 } };
  const cost = rng(COST_DIE);
  const stat = kind === 'violence' ? 'cha' : 'pow';
  const value = fieldNumber(c.values[stat]);
  return {
    cost,
    values: {
      [key]: ADAPT_MAX,
      ...(value === null ? {} : { [stat]: Math.max(Math.min(value, STAT_MIN), value - cost) }),
      ...(kind === 'violence' ? hurtBonds(c, cost) : {}),
    },
  };
}
