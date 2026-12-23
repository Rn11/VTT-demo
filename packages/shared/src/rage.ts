import type { DamageType } from './damage';
import type { Advantage } from './dice';

/**
 * Kampfrausch (D&D 5e) in den Bogenwerten: Laufzeit, Resistenz, Vorteil. Bewusst ohne Importe zur
 * Laufzeit, weil Schadensarten und Rettungswürfe darauf bauen; Klassenregeln: class-features.ts.
 */

type Values = Readonly<Record<string, unknown>>;

/** Bogenwert: verbleibende Runden; fehlt oder 0 = kein Kampfrausch. */
export const RAGE_KEY = 'rage';
/** Bogenwert: seit dem letzten eigenen Zugende angegriffen oder verletzt worden. */
export const RAGE_FED_KEY = 'rageFed';
/** 1 Minute. */
export const RAGE_ROUNDS = 10;

export const clearedRage: Readonly<Record<string, number | boolean>> = {
  [RAGE_KEY]: 0,
  [RAGE_FED_KEY]: false,
};

export const rageRounds = (values: Values | undefined): number =>
  Math.max(0, Number(values?.[RAGE_KEY]) || 0);

export const ragingValues = (values: Values | undefined): boolean => rageRounds(values) > 0;

const RESIST: readonly DamageType[] = ['bludgeoning', 'piercing', 'slashing'];

/** Resistenz gegen Hieb, Stich und Wucht. */
export const rageResists = (values: Values, type: DamageType): boolean =>
  ragingValues(values) && RESIST.includes(type);

/** Bogenfelder, deren Würfe an der Stärke hängen. */
const STR_FIELDS: ReadonlySet<string> = new Set(['str', 'athletics', 'saveStr']);

/** Vorteil auf Proben und Rettungswürfe mit Stärke (hebt Nachteil auf). */
export function rageMode(
  mode: Advantage,
  values: Values | undefined,
  field: string | undefined,
): Advantage {
  if (!field || !STR_FIELDS.has(field) || !ragingValues(values)) return mode;
  return mode === 'disadvantage' ? 'normal' : 'advantage';
}
