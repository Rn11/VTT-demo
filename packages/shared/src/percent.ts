import { z } from 'zod';
import { percentileOutcome, rollDice, TENS_MAX, type RollResult, type Rng } from './dice';
import { fieldNumber, getTemplate, type SheetField } from './sheets';
import type { Character } from './types';

/**
 * Prozentwürfe vom Bogen: Bonus-/Strafwürfel, forcierter Wurf und Glück ausgeben (Call of Cthulhu)
 * sowie Steigerungshaken und Steigerungsphase (Call of Cthulhu nach Erfolg, Delta Green nach
 * Fehlschlag). Haken stehen als `tick_<Feld>` in den Bogenwerten.
 */

const COC = 'coc7';
const DELTA_GREEN = 'deltagreen';
const SKILL_SECTION = 'Fertigkeiten';
const VALUE_MAX = 99;
/** CoC: Wurf über diesem Wert steigert immer. */
const ALWAYS_IMPROVES_ABOVE = 95;
/** CoC: Fertigkeit erreicht diesen Wert → Stabilität kommt zurück. */
const MASTERY = 90;
const COC_GAIN = '1d10';
const MASTERY_SANITY = '2d6';
const DELTA_GREEN_GAIN = '1d4';

/** Kein forcierter Wurf: Stabilität, Glück und Kampf. */
const NO_PUSH: ReadonlySet<string> = new Set(['san', 'luck', 'dodge', 'brawl', 'handgun']);
/** Hier hilft kein ausgegebenes Glück. */
const NO_LUCK: ReadonlySet<string> = new Set(['san', 'luck']);

/** Vermerk am Wurf: Bogenfeld und was nachträglich geschah. */
export interface PercentMark {
  field: string;
  pushed?: true;
  /** Ausgegebenes Glück (schon vom Ergebnis abgezogen). */
  luck?: number;
}

export const LUCK_LEVELS = ['regular', 'hard', 'extreme'] as const;
export type LuckLevel = (typeof LUCK_LEVELS)[number];

const id = z.string().min(1).max(64);
/** Bonus- (positiv) bzw. Strafwürfel (negativ). */
export const tensSchema = z.number().int().min(-TENS_MAX).max(TENS_MAX);

export const percentMessages = [
  /** Misslungenen Prozentwurf einmal forcieren (neu würfeln). */
  z.object({ type: z.literal('percent.push'), messageId: id, characterId: id }),
  /** Glück ausgeben, bis der Wurf den Erfolgsgrad erreicht. */
  z.object({
    type: z.literal('percent.luck'),
    messageId: id,
    characterId: id,
    level: z.enum(LUCK_LEVELS),
  }),
  /** Steigerungsphase für alle Spielercharaktere (nur SL). */
  z.object({ type: z.literal('percent.improve') }),
] as const;

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Kennt das System Bonus-/Strafwürfel (nicht für Stabilität)? */
export const allowsTens = (templateId: string, field: string): boolean =>
  templateId === COC && field !== 'san';

/** Hängt Bonus- bzw. Strafwürfel an einen reinen W100-Ausdruck. */
export const withTens = (expression: string, tens: number): string =>
  tens && expression === 'd100' ? `d100${tens > 0 ? 'b' : 'p'}${Math.abs(tens)}` : expression;

/** Steigert dieses System Fertigkeiten über Haken? */
export const hasImprovement = (templateId: string): boolean =>
  templateId === COC || templateId === DELTA_GREEN;

export const tickKey = (field: string): string => `tick_${field}`;

/** Fertigkeiten, die einen Steigerungshaken bekommen können. */
export function improvableFields(templateId: string): SheetField[] {
  if (!hasImprovement(templateId)) return [];
  return getTemplate(templateId)
    .sections.filter((s) => s.title === SKILL_SECTION)
    .flatMap((s) => s.fields.filter((f) => f.under));
}

export const isImprovable = (templateId: string, field: string): boolean =>
  improvableFields(templateId).some((f) => f.key === field);

const usedBonusDie = (roll: RollResult): boolean =>
  roll.terms.some((x) => x.type === 'dice' && x.tens?.mode === 'bonus');

const failed = (total: number, target: number): boolean =>
  ['failure', 'fumble'].includes(percentileOutcome(total, target));

/** Verdient der Wurf einen Haken? CoC: Erfolg ohne Bonuswürfel und Glück; Delta Green: Fehlschlag. */
export function earnsTick(
  templateId: string,
  field: string,
  roll: RollResult,
  target: number,
): boolean {
  if (!isImprovable(templateId, field)) return false;
  if (templateId === DELTA_GREEN) return roll.total > target;
  return !failed(roll.total, target) && !usedBonusDie(roll) && !roll.percent?.luck;
}

export interface PercentOptions {
  push: boolean;
  luck: { level: LuckLevel; cost: number }[];
}

const NO_OPTIONS: PercentOptions = { push: false, luck: [] };

/** Was der Charakter an diesem Wurf noch ändern kann (nur Call of Cthulhu). */
export function percentOptions(c: Sheet, roll: RollResult, target: number): PercentOptions {
  const mark = roll.percent;
  if (c.templateId !== COC || !mark || mark.pushed || mark.luck) return NO_OPTIONS;
  if (percentileOutcome(roll.total, target) === 'fumble') return NO_OPTIONS;
  const luck = NO_LUCK.has(mark.field) ? 0 : (fieldNumber(c.values['luck']) ?? 0);
  const goals: Record<LuckLevel, number> = {
    regular: target,
    hard: Math.floor(target / 2),
    extreme: Math.floor(target / 5),
  };
  return {
    push: roll.total > target && !NO_PUSH.has(mark.field),
    luck: LUCK_LEVELS.flatMap((level) => {
      const cost = roll.total - goals[level];
      return goals[level] >= 1 && cost > 0 && cost <= luck ? [{ level, cost }] : [];
    }),
  };
}

export const hasPercentOptions = (o: PercentOptions): boolean => o.push || o.luck.length > 0;

/** Forcierter Wurf: alles neu, die alten Würfel bleiben sichtbar. */
export function pushRoll(roll: RollResult, mark: PercentMark, rng: Rng): RollResult {
  const fresh = rollDice(roll.expression, rng);
  const terms = fresh.terms.map((term, i) => {
    const old = roll.terms[i];
    if (term.type !== 'dice' || old?.type !== 'dice') return term;
    const before = old.rolls.map(({ value }) => ({ value, kept: false, rerolled: true as const }));
    return { ...term, rolls: [...before, ...term.rolls] };
  });
  return { ...fresh, terms, percent: { ...mark, pushed: true } };
}

/** Glück vom Ergebnis abziehen. */
export const lowerRoll = (roll: RollResult, mark: PercentMark, cost: number): RollResult => ({
  ...roll,
  total: roll.total - cost,
  percent: { ...mark, luck: cost },
});

/** Ein Wert vor und nach der Steigerungsphase (gleich = kein Zuwachs). */
export interface Improvement {
  field: string;
  from: number;
  to: number;
}

interface ImproveResult {
  values: Character['values'];
  /** Fertigkeiten, dann ggf. Glück und Stabilität. */
  changes: Improvement[];
}

const raise = (from: number, gain: number): number =>
  Math.max(from, Math.min(VALUE_MAX, from + gain));

/** Zuwachs nach CoC: Wurf über dem Wert (oder über 95) gibt 1W10. */
function cocGain(value: number, always: boolean, rng: Rng): number {
  const check = rng(100);
  return check > value || (always && check > ALWAYS_IMPROVES_ABOVE)
    ? rollDice(COC_GAIN, rng).total
    : 0;
}

/** Steigerungsphase eines Bogens; null = nichts zu würfeln. */
export function improve(c: Sheet, rng: Rng): ImproveResult | null {
  const coc = c.templateId === COC;
  const skills = improvableFields(c.templateId)
    .filter((f) => c.values[tickKey(f.key)] === true)
    .map(({ key }): Improvement => {
      const from = fieldNumber(c.values[key]) ?? 0;
      const gain = coc ? cocGain(from, true, rng) : rollDice(DELTA_GREEN_GAIN, rng).total;
      return { field: key, from, to: raise(from, gain) };
    });
  const luck = coc ? fieldNumber(c.values['luck']) : null;
  const san = coc ? fieldNumber(c.values['san']) : null;
  const mastered = skills.filter((s) => s.from < MASTERY && s.to >= MASTERY);
  const relief = mastered.reduce((n) => n + rollDice(MASTERY_SANITY, rng).total, 0);
  const changes = [
    ...skills,
    ...(luck === null
      ? []
      : [{ field: 'luck', from: luck, to: raise(luck, cocGain(luck, false, rng)) }]),
    ...(san === null || relief === 0 ? [] : [{ field: 'san', from: san, to: raise(san, relief) }]),
  ];
  if (!changes.length) return null;
  return {
    values: {
      ...c.values,
      ...Object.fromEntries(changes.map((x) => [x.field, x.to])),
      ...Object.fromEntries(skills.map((x) => [tickKey(x.field), false])),
    },
    changes,
  };
}

/** Änderungen als kurzer Text für die Systemmeldung (`spot:40:47;…`), der Client übersetzt. */
export const packImprovements = (list: readonly Improvement[]): string =>
  list.map((x) => `${x.field}:${x.from}:${x.to}`).join(';');

/** Gegenstück zu `packImprovements`, mit deutschem Feldnamen. */
export function unpackImprovements(
  templateId: string,
  packed: string,
): (Improvement & { label: string })[] {
  const fields = getTemplate(templateId).sections.flatMap((s) => s.fields);
  return packed.split(';').flatMap((part) => {
    const [field = '', from, to] = part.split(':');
    const label = fields.find((f) => f.key === field)?.label;
    return label ? [{ field, from: Number(from), to: Number(to), label }] : [];
  });
}
