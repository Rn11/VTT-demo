import { SKILL_ABILITY, type SkillKey } from './chargen-data';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Göttliche Ordnung „Thaumaturg“ und Urtümliche Ordnung „Magier“ (SRD 5.2.1): WE-Modifikator, mindestens
 * +1, auf zwei Fertigkeiten. Der Bonus steckt im Bogenwert der Fertigkeit; ein Merker hält fest, wie viel
 * davon er ist. Wer Übung am Wert erkennt oder ihn erhöht, rechnet mit `bareValues`.
 */

type Values = Character['values'];

const ORDERS = {
  thaumaturge: { key: 'thaumaturgeBonus', skills: ['arcana', 'religion'] },
  magician: { key: 'magicianBonus', skills: ['arcana', 'nature'] },
} as const satisfies Readonly<Record<string, { key: string; skills: readonly SkillKey[] }>>;
export type OrderKey = keyof typeof ORDERS;
const ORDER_KEYS = Object.keys(ORDERS) as OrderKey[];

const MIN_BONUS = 1;
const applied = (values: Values, o: OrderKey): number => fieldNumber(values[ORDERS[o].key]) ?? 0;

export const isOrder = (key: string | undefined): key is OrderKey =>
  key !== undefined && Object.hasOwn(ORDERS, key);

/** Ordnungen, die der Bogen schon einrechnet. */
export const ordersOf = (values: Values): OrderKey[] =>
  ORDER_KEYS.filter((o) => applied(values, o) > 0);

/** Werte ohne den Bonus der Ordnungen (auch ohne Merker, also gefahrlos doppelt anwendbar). */
export function bareValues(values: Values): Values {
  const orders = ordersOf(values);
  if (!orders.length) return values;
  const markers: readonly string[] = orders.map((o) => ORDERS[o].key);
  const out: Values = Object.fromEntries(
    Object.entries(values).filter(([k]) => !markers.includes(k)),
  );
  for (const o of orders)
    for (const s of ORDERS[o].skills) {
      const v = fieldNumber(out[s]);
      if (v !== null) out[s] = v - applied(values, o);
    }
  return out;
}

/** Bonus der Ordnungen auf Werte ohne ihn: geänderte Fertigkeiten und Merker. */
export function orderValues(bare: Values, orders: readonly OrderKey[]): Values {
  const bonus = Math.max(MIN_BONUS, abilityModifier(fieldNumber(bare['wis']) ?? 10));
  const out: Values = {};
  for (const o of new Set(orders)) {
    out[ORDERS[o].key] = bonus;
    for (const s of ORDERS[o].skills) {
      const plain = abilityModifier(fieldNumber(bare[SKILL_ABILITY[s]]) ?? 10);
      out[s] = (fieldNumber(out[s]) ?? fieldNumber(bare[s]) ?? plain) + bonus;
    }
  }
  return out;
}
