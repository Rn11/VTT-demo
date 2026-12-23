import { z } from 'zod';
import type { CocStat } from './chargen-inv-data';

/**
 * Altersfolgen in Call of Cthulhu: Jugendliche sind schwächer und weniger gebildet, haben aber mehr
 * Glück; mit den Jahren schwinden Körper und Erscheinung, dafür steigt womöglich die Bildung.
 */

export type CocScores = Record<CocStat, number>;
export const COC_AGE = { min: 15, max: 89, start: 30 } as const;

const AGE_STATS = ['str', 'con', 'dex', 'siz'] as const;
/** Werte, von denen das Alter Punkte nimmt. */
export type AgeStat = (typeof AGE_STATS)[number];
export type AgeLoss = Partial<Record<AgeStat, number>>;

interface AgeRule {
  /** Gilt bis zu diesem Alter. */
  until: number;
  /** Abzug, frei verteilt auf `from`. */
  loss: number;
  from: readonly AgeStat[];
  app: number;
  edu: number;
  /** Steigerungswürfe auf Bildung. */
  checks: number;
}

const BODY: readonly AgeStat[] = ['str', 'con', 'dex'];
const YOUNG_UNTIL = 19;
const AGE_RULES: readonly AgeRule[] = [
  { until: YOUNG_UNTIL, loss: 5, from: ['str', 'siz'], app: 0, edu: 5, checks: 0 },
  { until: 39, loss: 0, from: BODY, app: 0, edu: 0, checks: 1 },
  { until: 49, loss: 5, from: BODY, app: 5, edu: 0, checks: 2 },
  { until: 59, loss: 10, from: BODY, app: 10, edu: 0, checks: 3 },
  { until: 69, loss: 20, from: BODY, app: 15, edu: 0, checks: 4 },
  { until: 79, loss: 40, from: BODY, app: 20, edu: 0, checks: 4 },
  { until: COC_AGE.max, loss: 80, from: BODY, app: 25, edu: 0, checks: 4 },
];
const CHECKS_MAX = 4;
/** Tiefer sinkt kein Wert durch das Alter. */
const STAT_FLOOR = 5;
const STEP = 5;
const EDU_MAX = 99;

export const cocAgeRule = (age: number): AgeRule =>
  AGE_RULES.find((r) => age <= r.until) ?? AGE_RULES[AGE_RULES.length - 1]!;

/** Bis 19 Jahre zählt der bessere von zwei Glückswürfen. */
export const cocBestLuck = (age: number): boolean => age <= YOUNG_UNTIL;

const lossPoints = z.number().int().min(0).max(99);
/** Teil der Wahl im Assistenten. */
export const cocAgeSchema = {
  age: z.number().int().min(COC_AGE.min).max(COC_AGE.max),
  /** Verteilter Abzug auf Stärke, Konstitution, Geschicklichkeit bzw. Größe. */
  ageLoss: z.partialRecord(z.enum(AGE_STATS), lossPoints).optional(),
  /** Bildungswurf: abwechselnd W100 und W10 je Steigerung; fehlt = Bildung bleibt. */
  eduRoll: z
    .array(z.number().int().min(1).max(100))
    .max(CHECKS_MAX * 2)
    .optional(),
};

export interface AgeChoice {
  scores: CocScores;
  age: number;
  ageLoss?: AgeLoss | undefined;
  eduRoll?: readonly number[] | undefined;
}

/** Würfelausdruck der Bildungswürfe, leer = keine. */
export const eduRollExpression = (age: number): string =>
  Array.from({ length: cocAgeRule(age).checks }, () => '1d100+1d10').join('+');

const spare = (scores: CocScores, k: AgeStat): number => Math.max(0, scores[k] - STAT_FLOOR);

/** Wie viele Punkte das Alter kostet (weniger, wenn die Werte nicht reichen). */
export function ageLossTotal(scores: CocScores, age: number): number {
  const { loss, from } = cocAgeRule(age);
  return Math.min(
    loss,
    from.reduce((s, k) => s + spare(scores, k), 0),
  );
}

/** Vorschlag: jeweils vom höchsten Wert abziehen. */
export function suggestAgeLoss(scores: CocScores, age: number): AgeLoss {
  const { from } = cocAgeRule(age);
  let left = ageLossTotal(scores, age);
  let out: AgeLoss = {};
  while (left > 0) {
    const rest = (k: AgeStat) => spare(scores, k) - (out[k] ?? 0);
    const top = from.reduce((a, b) => (rest(b) > rest(a) ? b : a));
    const step = Math.min(STEP, left, rest(top));
    out = { ...out, [top]: (out[top] ?? 0) + step };
    left -= step;
  }
  return out;
}

export function cocAgeValid({ scores, age, ageLoss = {}, eduRoll }: AgeChoice): boolean {
  const { from, checks } = cocAgeRule(age);
  const total = AGE_STATS.reduce((s, k) => s + (ageLoss[k] ?? 0), 0);
  return (
    total === ageLossTotal(scores, age) &&
    AGE_STATS.every((k) => {
      const n = ageLoss[k] ?? 0;
      return n === 0 || (from.includes(k) && n <= spare(scores, k));
    }) &&
    (!eduRoll || eduRoll.length === checks * 2)
  );
}

/** Steigerungswürfe der Reihe nach: W100 über der Bildung gibt 1W10 dazu. */
function raiseEdu(edu: number, roll: readonly number[]): number {
  return roll.reduce(
    (now, check, i) =>
      i % 2 === 0 && check > now ? Math.min(EDU_MAX, now + (roll[i + 1] ?? 0)) : now,
    edu,
  );
}

/** Werte nach den Altersfolgen. */
export function cocAgedScores({ scores, age, ageLoss = {}, eduRoll = [] }: AgeChoice): CocScores {
  const rule = cocAgeRule(age);
  const less = (k: AgeStat) => scores[k] - (ageLoss[k] ?? 0);
  return {
    ...scores,
    str: less('str'),
    con: less('con'),
    dex: less('dex'),
    siz: less('siz'),
    app: Math.max(Math.min(scores.app, STAT_FLOOR), scores.app - rule.app),
    edu: raiseEdu(scores.edu - rule.edu, eduRoll),
  };
}
