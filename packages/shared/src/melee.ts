import { classLevel, rageDamage, raging } from './class-features';
import type { Combatant } from './combat';
import type { DamageType } from './damage';
import { formatTerm, parseDice } from './dice';
import { isUnarmed, monkLevel, usesMartialArts } from './monk';
import { rulesOf, type Edition } from './edition';
import { fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Klassenmerkmale am Nahkampfangriff (D&D 5e, SRD 5.1): Zusatzschaden im Kampfrausch, Tollkühner
 * Angriff, Brutaler kritischer Treffer, Verbessertes göttliches Niederstrecken.
 * Ausführung: server/attack.ts.
 */

export const RECKLESS_LEVEL = 2;
export const IMPROVED_SMITE_LEVEL = 11;
/** Jeder Nahkampftreffer mit einer Waffe, bei kritischem Treffer doppelt. */
export const IMPROVED_SMITE_DICE = '1d8';
export const IMPROVED_SMITE_TYPE: DamageType = 'radiant';

/** Greift diese Waffe mit Stärke an? Geworfen (`ranged`) zählt es nur im Regelstand 2024. */
export function strengthAttack(
  edition: Edition,
  c: Character,
  it: SheetItem | null,
  ranged: boolean,
): boolean {
  if (!it?.weapon || it.weapon === 'dex') return false;
  if (ranged && !rulesOf(edition).strengthThrown) return false;
  if (it.weapon !== 'finesse' && !usesMartialArts(edition, c, it)) return true;
  const score = (k: string) => fieldNumber(c.values[k]) ?? 10;
  return score('dex') <= score('str');
}

/**
 * Waffenloser Schlag wie eine Waffe: Kampfrausch, Tollkühn und Brutaler Hieb zählen auch hier. Der
 * Mönch nimmt das bessere Attribut; null = der Wurf ist kein Schlag.
 */
export const fistOf = (c: Character | null, label: string | undefined): SheetItem | null =>
  c && isUnarmed(c, label)
    ? {
        kind: 'item',
        name: label ?? '',
        qty: 1,
        note: '',
        roll: '',
        uses: null,
        usesMax: null,
        weapon: monkLevel(c) > 0 ? 'finesse' : 'str',
      }
    : null;

/** Zusatzschaden des Kampfrauschs für einen Angriff mit Stärke („+2“), sonst leer. */
export function rageTerm(
  edition: Edition,
  c: Character | null,
  it: SheetItem | null,
  ranged: boolean,
): string {
  if (!c || !raging(c) || !strengthAttack(edition, c, it, ranged)) return '';
  const level = classLevel(c, 'barbarian');
  return level > 0 ? `+${rageDamage(level)}` : '';
}

/** Zusätzliche Waffenwürfel bei kritischem Treffer nach Barbarenstufe. */
export const brutalDice = (level: number): number =>
  level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0;

/** Brutaler kritischer Treffer als Ausdruck („1d12“): Würfel wie der erste im Schaden; null = keiner. */
export function brutalTerm(edition: Edition, c: Character, damage: string): string | null {
  if (rulesOf(edition).brutal !== 'critical') return null;
  const count = brutalDice(classLevel(c, 'barbarian'));
  const die = parseDice(damage).find((t) => t.type === 'dice');
  if (!count || die?.type !== 'dice') return null;
  return formatTerm({ ...die, keep: null, sign: 1, count }, true);
}

/** Brutaler Hieb (2024, ab Stufe 9): Wirkung, die der Barbar vor dem Angriff ansagt. */
export const BRUTAL_EFFECTS = ['forceful', 'hamstring', 'staggering', 'sundering'] as const;
export type BrutalEffect = (typeof BRUTAL_EFFECTS)[number];

/** Ab Stufe 13 auch Taumelhieb und Trümmerhieb. */
const BRUTAL_LEVEL: Readonly<Record<BrutalEffect, number>> = {
  forceful: 9,
  hamstring: 9,
  staggering: 13,
  sundering: 13,
};

export const BRUTAL_STRIKE_LEVEL = 9;
const BRUTAL_TWO_DICE_LEVEL = 17;

/** Zusatzwürfel des Brutalen Hiebs; null = der Bogen kennt ihn nicht. */
export function brutalStrike(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
): string | null {
  const level = classLevel(c, 'barbarian');
  if (rulesOf(edition).brutal !== 'strike' || level < BRUTAL_STRIKE_LEVEL) return null;
  return level >= BRUTAL_TWO_DICE_LEVEL ? '2d10' : '1d10';
}

/** Wirkungen, die der Barbar ansagen kann. */
export const brutalEffects = (
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
): BrutalEffect[] =>
  brutalStrike(edition, c)
    ? BRUTAL_EFFECTS.filter((k) => classLevel(c, 'barbarian') >= BRUTAL_LEVEL[k])
    : [];

/** Wirkungen je Hieb: ab Stufe 17 zwei verschiedene. */
export const brutalMax = (c: Pick<Character, 'templateId' | 'values'>): number =>
  classLevel(c, 'barbarian') >= BRUTAL_TWO_DICE_LEVEL ? 2 : 1;

/** Angesagte Wirkungen; ein einzelner Name stammt aus einem Kampf vor Version 1.5. */
export function armedBrutals(c: Pick<Combatant, 'brutal'> | undefined): BrutalEffect[] {
  const armed: unknown = c?.brutal;
  return BRUTAL_EFFECTS.filter((k) => (Array.isArray(armed) ? armed.includes(k) : armed === k));
}
