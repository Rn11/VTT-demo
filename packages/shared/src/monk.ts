import { computeAc } from './armor';
import { classLevel } from './class-features';
import { formatTerm, parseDice } from './dice';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character, QuickRoll, SheetItem } from './types';

/**
 * Mönch (D&D 5e, SRD 5.1): waffenloser Schlag mit Kampfkunstwürfel, Ki-Aktionen und
 * Betäubender Schlag, Kampfkunst mit Mönchswaffen (weapons.ts). Ausführung: server/casterFeatures.ts.
 */

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Ki-Aktionen (je 1 Ki, Bonusaktion): Schlaghagel, Geduldige Verteidigung, Schritt des Windes. */
export const KI_ACTIONS = ['flurry', 'patientDefense', 'stepDash', 'stepDisengage'] as const;
export type KiAction = (typeof KI_ACTIONS)[number];

export const KI_LEVEL = 2;
export const STUN_LEVEL = 5;
/** Zählt zu Beginn jedes Zugs des Ziels herunter: deckt dessen nächsten Zug ganz ab. */
export const STUN_ROUNDS = 2;

export const monkLevel = (c: Sheet): number => classLevel(c, 'monk');

/** Kampfkunstwürfel nach Mönchsstufe. */
export const martialDie = (level: number): number =>
  level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4;

/** Einfache Nahkampfwaffen ohne „zweihändig“ und das Kurzschwert (SRD 5.1), auch magisch (+1). */
const MONK_WEAPON =
  /^(kurzschwert|shortsword|knüppel|club|dolch|dagger|beil|handbeil|handaxe|wurfspeer|javelin|leichter hammer|light hammer|streitkolben|mace|kampfstab|quarterstaff|sichel|sickle|speer|spear)(\s*\+\d)?$/i;
const SIMPLE_MELEE = /einfache nahkampfwaffe|simple melee weapon/i;
const UNWIELDY = /zweihändig|two-handed|\bschwer\b|\bheavy\b/i;

export const isMonkWeapon = (it: Pick<SheetItem, 'name' | 'note' | 'weapon'>): boolean =>
  !!it.weapon &&
  it.weapon !== 'dex' &&
  !UNWIELDY.test(it.note) &&
  (SIMPLE_MELEE.test(it.note) || MONK_WEAPON.test(it.name.trim()));

/** Führt der Mönch diese Waffe mit Kampfkunst? Nur ohne Rüstung und Schild. */
export function usesMartialArts(
  c: Sheet & { items?: readonly SheetItem[] },
  it: Pick<SheetItem, 'name' | 'note' | 'weapon'>,
): boolean {
  if (monkLevel(c) <= 0 || !isMonkWeapon(it)) return false;
  const { armor, shield } = computeAc({ ...c, items: [...(c.items ?? [])] });
  return !armor && !shield;
}

/** Kampfkunstwürfel statt des Waffenwürfels, wenn er größer ist. */
export function martialDice(c: Sheet, roll: string): string {
  const die = martialDie(monkLevel(c));
  const terms = parseDice(roll);
  const at = terms.findIndex((t) => t.type === 'dice');
  return terms
    .map((t, i) =>
      formatTerm(
        i === at && t.type === 'dice' && t.count === 1 && t.sides < die ? { ...t, sides: die } : t,
        i === 0,
      ),
    )
    .join('');
}

const mod = (c: Sheet, key: string): number => abilityModifier(fieldNumber(c.values[key]) ?? 10);

/** SG des Betäubenden Schlags: 8 + Übungsbonus + Weisheit. */
export const kiDc = (c: Sheet): number => 8 + (fieldNumber(c.values['prof']) ?? 0) + mod(c, 'wis');

const NAMES = ['Waffenloser Schlag', 'Unarmed Strike'] as const;
const BONUS_SUFFIX = ' (BA)';

/** Name des Schlags in der Sprache des Bogens (Eintrag „Kampfkunst“ bzw. „Martial Arts“). */
export const unarmedName = (c: Pick<Character, 'items'>): string =>
  NAMES[c.items.some((it) => /^martial arts\b/i.test(it.name)) ? 1 : 0];

/** Waffenloser Schlag eines Mönchs als Angriff und Schaden; null = kein Mönch. */
export function unarmedStrike(c: Sheet): { attack: string; damage: string } | null {
  const level = monkLevel(c);
  if (level <= 0) return null;
  const best = Math.max(mod(c, 'str'), mod(c, 'dex'));
  const damage = `1d${martialDie(level)}`;
  return {
    attack: `d20${signed(best + (fieldNumber(c.values['prof']) ?? 0))}`,
    damage: best === 0 ? damage : `${damage}${signed(best)}`,
  };
}

/** Ist dieser Wurf der waffenlose Schlag des Mönchs? */
export const isUnarmed = (c: Sheet, label: string | undefined): boolean =>
  monkLevel(c) > 0 && NAMES.some((n) => label === n || label === n + BONUS_SUFFIX);

export const UNARMED_RANGE = { melee: 1.5 } as const;

/** Schnellwürfe: Schlag in der Angriffsaktion und als Bonusaktion (Kampfkunst). */
export function unarmedRolls(c: Sheet & Pick<Character, 'items'>): QuickRoll[] {
  const strike = unarmedStrike(c);
  if (!strike) return [];
  const name = unarmedName(c);
  // Eigene Waffe gleichen Namens im Inventar geht vor.
  if (c.items.some((it: SheetItem) => it.weapon && it.name === name)) return [];
  return [
    { label: name, cost: 'attack' as const },
    { label: name + BONUS_SUFFIX, cost: 'bonus' as const },
  ].flatMap(({ label, cost }): QuickRoll[] => [
    { label, expression: strike.attack, cost, range: UNARMED_RANGE },
    { label: `${label} ⚔`, expression: strike.damage, damageType: 'bludgeoning' },
  ]);
}
