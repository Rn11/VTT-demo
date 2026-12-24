import { z } from 'zod';
import { handShape } from './hand-schema';
import { rollDice, type Rng, type RollResult } from './dice';
import { MIND_TRAITS, mindTraits, packTraits } from './madness';
import { duelLevel } from './percentDuel';
import { dgSanity, type SanityApplied } from './sanity';
import { fieldNumber, getTemplate } from './sheets';
import type { Character } from './types';

/**
 * Bindungen in Delta Green: stehen als Zeilen „Name: 12“ im Bogenfeld. Ein Stabilitätsverlust
 * lässt sich auf eine Bindung abwälzen; zwischen den Einsätzen pflegt oder vernachlässigt man sie.
 */

const DG = 'deltagreen';
export const BONDS = 'bonds';
/** Bogenwert: Dieser Agent darf noch eine Beschäftigung wählen. */
export const DOWNTIME = 'downtime';

const BOND_LINE = /^(\s*)(\S.{0,78}?)([\s:]+)(\d{1,3})\s*$/;
export const BOND_NAME_MAX = 60;
const PROJECT_DIE = 4;

export interface Bond {
  /** Zeile im Feld (eindeutig auch bei gleichen Namen). */
  line: number;
  name: string;
  value: number;
}

type Sheet = Pick<Character, 'templateId' | 'values'>;
type Values = Character['values'];

const bondText = (c: Sheet): string =>
  c.templateId === DG && typeof c.values[BONDS] === 'string' ? c.values[BONDS] : '';

export function bondsOf(c: Sheet): Bond[] {
  return bondText(c)
    .split('\n')
    .flatMap((text, line) => {
      const m = BOND_LINE.exec(text);
      return m ? [{ line, name: m[2]!, value: Number(m[4]) }] : [];
    });
}

/** Bindung mit diesem Namen, die noch etwas hält. */
export const bondNamed = (c: Sheet, name: string | undefined): Bond | null =>
  bondsOf(c).find((b) => b.name === name && b.value > 0) ?? null;

/** Feldtext mit neuem Wert einer Bindung; übrige Zeilen bleiben wörtlich. */
function withBond(c: Sheet, bond: Bond, value: number): string {
  return bondText(c)
    .split('\n')
    .map((text, i) =>
      i === bond.line
        ? text.replace(BOND_LINE, (_m, a: string, n: string, s: string) => `${a}${n}${s}${value}`)
        : text,
    )
    .join('\n');
}

/** Alle Bindungen sinken um `n` (Gewöhnung an Gewalt), nie unter 0. */
export function hurtBonds(c: Sheet, n: number): Values {
  const text = bondsOf(c).reduce(
    (t, b) => withBond({ ...c, values: { ...c.values, [BONDS]: t } }, b, Math.max(0, b.value - n)),
    bondText(c),
  );
  return text ? { [BONDS]: text } : {};
}

const stat = (c: Sheet, key: string): number => Math.max(0, fieldNumber(c.values[key]) ?? 0);

/** Lässt sich dieser Verlust (noch) auf eine Bindung abwälzen? Nur der letzte Stand des Bogens zählt. */
export function canProject(c: Sheet, s: SanityApplied): boolean {
  return (
    c.templateId === DG &&
    s.loss > 0 &&
    s.bpBefore !== undefined &&
    s.sanBefore !== undefined &&
    stat(c, 'bp') === (s.breakingPoint ?? s.bpBefore) &&
    !s.bonded &&
    !s.disorder &&
    stat(c, 'san') === s.sanAfter &&
    stat(c, 'wp') > 0 &&
    bondsOf(c).some((b) => b.value > 0)
  );
}

/** Abwälzen: 1W4 Willenskraftpunkte, Verlust und Bindung sinken um so viel. */
export function projectOntoBond(
  c: Sheet,
  s: SanityApplied,
  bond: Bond,
  rng: Rng,
): { values: Values; sanity: SanityApplied } {
  const amount = Math.min(rng(PROJECT_DIE), s.loss, stat(c, 'wp'), bond.value);
  const loss = s.loss - amount;
  const bpBefore = s.bpBefore ?? 0;
  const settled = dgSanity(s.sanBefore ?? 0, loss, bpBefore, stat(c, 'pow'));
  const { breakingPoint: _old, ...rest } = s;
  return {
    values: {
      ...c.values,
      san: settled.sanAfter,
      bp: settled.breakingPoint ?? bpBefore,
      wp: stat(c, 'wp') - amount,
      [BONDS]: withBond(c, bond, bond.value - amount),
    },
    sanity: { ...rest, ...settled, loss, bonded: amount },
  };
}

// ---------------------------------------------------------------------------------------------
// Zeit zwischen den Einsätzen

export const PURSUITS = [
  'duty',
  'nature',
  'newBond',
  'therapy',
  'training',
  'motivation',
  'case',
] as const;
export type Pursuit = (typeof PURSUITS)[number];

const id = z.string().min(1).max(64);
const oneLine = z
  .string()
  .trim()
  .min(1)
  .max(BOND_NAME_MAX)
  .regex(/^[^\r\n]*$/);
export const DOWNTIME_DAYS_MAX = 365;

export const bondMessages = [
  /** Verlust aus einem Stabilitätswurf auf eine Bindung abwälzen. */
  z.object({
    type: z.literal('bond.project'),
    messageId: id,
    characterId: id,
    bond: z.string().min(1).max(80),
  }),
  /** Störung nach erreichtem Bruchpunkt auswürfeln. */
  z.object({ type: z.literal('disorder.roll'), messageId: id, characterId: id }),
  /** SL: Zeit zwischen den Einsätzen; jeder Agent wählt eine Beschäftigung. */
  z.object({
    type: z.literal('downtime.open'),
    days: z.number().int().min(0).max(DOWNTIME_DAYS_MAX),
  }),
  z.object({ type: z.literal('downtime.close') }),
  z.object({
    type: z.literal('downtime.spend'),
    characterId: id,
    pursuit: z.enum(PURSUITS),
    /** Bindung, die gepflegt wird bzw. leidet. */
    bond: z.string().min(1).max(80).optional(),
    /** Neue Bindung. */
    name: oneLine.optional(),
    /** Fertigkeit oder Wert zum Üben. */
    field: z.string().min(1).max(40).optional(),
    ...handShape,
  }),
] as const;

export const inDowntime = (c: Sheet): boolean => c.templateId === DG && c.values[DOWNTIME] === true;

const SKILL_MAX = 99;
const STAT_MAX = 18;
const LUCK_TARGET = 50;
const STAT_FACTOR = 5;
const SAN_PER_POW = 5;

/** Felder, die man zwischen den Einsätzen üben kann: Werte und Fertigkeiten. */
export const trainableFields = () =>
  getTemplate(DG)
    .sections.filter((s) => s.title === 'Werte' || s.title === 'Fertigkeiten')
    .flatMap((s) => s.fields.filter((f) => f.under));

export interface DowntimeChoice {
  pursuit: Pursuit;
  bond?: Bond | undefined;
  name?: string | undefined;
  field?: string | undefined;
}

export interface DowntimeResult {
  values: Values;
  /** Wurf mit Zielwert; „Am Fall dranbleiben“ hat keinen. */
  roll: RollResult | null;
  target: number | null;
  /** Änderungen für das Protokoll, ohne Namen der Bindungen. */
  effects: Record<string, number>;
}

type Outcome = 'fumble' | 'fail' | 'success' | 'crit';

/** Ausgang eines Prozentwurfs in Delta Green samt Patzer. */
export function dgOutcome(total: number, target: number): Outcome {
  const level = duelLevel(DG, total, target);
  if (level > 0) return level === 4 ? 'crit' : 'success';
  return total >= 100 || total % 11 === 0 ? 'fumble' : 'fail';
}

const DICE = { d4: 4, d6: 6, d10: 10 } as const;

/** Fehlt noch eine Angabe (Bindung, Übungsfeld, neuer Name)? Vergebene Namen gelten nicht. */
export const missingChoice = (c: Sheet, x: DowntimeChoice): boolean =>
  (!x.bond && (x.pursuit === 'duty' || bondsOf(c).some((b) => b.value > 0))) ||
  (x.pursuit === 'newBond' && (!x.name || bondsOf(c).some((b) => b.name === x.name))) ||
  (x.pursuit === 'training' && !trainableFields().some((f) => f.key === x.field));

/** Beschäftigung abrechnen; `missingChoice` ist schon geprüft. */
export function spendDowntime(c: Sheet, x: DowntimeChoice, rng: Rng): DowntimeResult {
  const san = stat(c, 'san');
  const pow = stat(c, 'pow');
  const cha = stat(c, 'cha');
  const trained = trainableFields().find((f) => f.key === x.field);
  const target =
    x.pursuit === 'case'
      ? null
      : x.pursuit === 'therapy'
        ? LUCK_TARGET
        : x.pursuit === 'newBond'
          ? cha * STAT_FACTOR
          : x.pursuit === 'training'
            ? stat(c, trained!.key) * (trained!.underMul ?? 1)
            : san;
  const roll = target === null ? null : rollDice('d100', rng);
  const outcome = roll && dgOutcome(roll.total, target!);
  const good = outcome === 'crit' || outcome === 'success';

  let sanDelta = 0;
  let bondDelta = -1;
  const extra: Values = {};
  const effects: Record<string, number> = {};
  switch (x.pursuit) {
    case 'duty':
      bondDelta = good ? rng(DICE.d6) : outcome === 'fumble' ? -rng(DICE.d4) : 0;
      sanDelta = outcome === 'crit' ? 1 : outcome === 'fumble' ? -1 : 0;
      break;
    case 'nature':
      sanDelta =
        outcome === 'crit'
          ? DICE.d4
          : good
            ? rng(DICE.d4)
            : outcome === 'fumble'
              ? -rng(DICE.d4)
              : 0;
      break;
    case 'newBond':
      bondDelta = good ? -rng(DICE.d4) : 0;
      break;
    case 'therapy': {
      sanDelta = outcome === 'crit' ? DICE.d4 : good ? rng(DICE.d4) : outcome === 'fumble' ? -1 : 0;
      const traits = mindTraits(c);
      if (outcome === 'crit' && traits.length) {
        extra[MIND_TRAITS] = packTraits(traits.slice(0, -1));
        effects['cured'] = 1;
      }
      break;
    }
    case 'training': {
      // Wer noch etwas zu lernen hat (Fehlschlag), wird besser.
      const from = stat(c, trained!.key);
      const isStat = trained!.underMul !== undefined;
      const cap = Math.max(from, isStat ? STAT_MAX : SKILL_MAX);
      const to = good ? from : Math.min(cap, from + (isStat ? 1 : rng(DICE.d10)));
      extra[trained!.key] = to;
      effects['trained'] = to - from;
      break;
    }
    case 'motivation':
      sanDelta = outcome === 'crit' ? rng(DICE.d4) : good ? 1 : outcome === 'fumble' ? -1 : 0;
      break;
    case 'case':
      sanDelta = rng(DICE.d6) - 3;
      break;
  }
  const sanMax = Math.max(san, pow * SAN_PER_POW);
  const sanAfter = Math.max(0, Math.min(sanMax, san + sanDelta));
  const bondFrom = x.bond?.value ?? 0;
  const bondTo = Math.max(0, Math.min(Math.max(bondFrom, cha), bondFrom + bondDelta));
  const bonds = x.bond ? withBond(c, x.bond, bondTo) : bondText(c);
  const born = x.pursuit === 'newBond' && good ? Math.ceil(cha / 2) : 0;
  if (sanAfter !== san) effects['san'] = sanAfter - san;
  if (x.bond && bondTo !== bondFrom) effects['bond'] = bondTo - bondFrom;
  if (born) effects['newBond'] = born;
  return {
    values: {
      ...c.values,
      ...extra,
      san: sanAfter,
      ...(pow ? { wp: Math.max(pow, stat(c, 'wp')) } : {}),
      [BONDS]: born ? [bonds, `${x.name}: ${born}`].filter(Boolean).join('\n') : bonds,
      [DOWNTIME]: false,
    },
    roll,
    target,
    effects,
  };
}

/** Folgen als kurzer Text für die Systemmeldung (`san:3;bond:-1`), der Client übersetzt. */
export const packEffects = (e: Record<string, number>): string =>
  Object.entries(e)
    .map(([k, n]) => `${k}:${n}`)
    .join(';');

export const unpackEffects = (packed: string): { key: string; n: number }[] =>
  packed.split(';').flatMap((part) => {
    const [key = '', n] = part.split(':');
    return key && Number.isFinite(Number(n)) ? [{ key, n: Number(n) }] : [];
  });
