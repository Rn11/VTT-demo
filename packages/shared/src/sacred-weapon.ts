import { isDevoted } from './caster-features';
import { hasOwnRule } from './own-rules';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Göttliche Macht: Geheiligte Waffe (Paladin, Eid der Hingabe; D&D 5e, SRD 5.1). Eine Waffe trifft
 * 1 Minute lang besser und leuchtet. Laufzeit und Waffe stehen in den Bogenwerten, damit sie auch
 * ohne Figur zählen. Ausführung: server/sacredWeapon.ts.
 */

type Values = Readonly<Record<string, unknown>>;

/** Bogenwert: verbleibende Runden; fehlt oder 0 = nicht geheiligt. */
export const SACRED_KEY = 'sacredWeapon';
/** Bogenwert: Name der geheiligten Waffe. */
export const SACRED_BLADE_KEY = 'sacredBlade';
/** 1 Minute. */
export const SACRED_ROUNDS = 10;

export const clearedSacred: Readonly<Record<string, number | string>> = {
  [SACRED_KEY]: 0,
  [SACRED_BLADE_KEY]: '',
};

export const sacredRounds = (values: Values | undefined): number =>
  Math.max(0, Number(values?.[SACRED_KEY]) || 0);

export const canSanctify = (c: Pick<Character, 'templateId' | 'values'>): boolean =>
  isDevoted(c) || (c.templateId === 'dnd5e' && hasOwnRule(c.values, 'sacredWeapon'));

/** Waffen, die sich heiligen lassen: geführte zuerst. */
export const sacredWeapons = (items: readonly SheetItem[]): SheetItem[] => {
  const weapons = items.filter((it) => it.kind === 'item' && !!it.weapon && it.qty > 0);
  return [...weapons.filter((it) => it.equipped), ...weapons.filter((it) => !it.equipped)];
};

/** Bonus der geheiligten Waffe auf den Angriff (Charisma, mindestens +1), sonst leer. */
export function sacredTerm(
  c: Pick<Character, 'values'> | null,
  it: Pick<SheetItem, 'name'> | null,
): string {
  if (!c || !it || !sacredRounds(c.values) || c.values[SACRED_BLADE_KEY] !== it.name) return '';
  return signed(Math.max(1, abilityModifier(fieldNumber(c.values['cha']) ?? 10)));
}
