import { classLevel, rageDamage, raging } from './class-features';
import type { DamageType } from './damage';
import { formatTerm, parseDice } from './dice';
import { usesMartialArts } from './monk';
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

/** Trifft diese Waffe im Nahkampf mit Stärke? */
export function strengthMelee(c: Character, it: SheetItem | null, ranged: boolean): boolean {
  if (!it?.weapon || ranged || it.weapon === 'dex') return false;
  if (it.weapon !== 'finesse' && !usesMartialArts(c, it)) return true;
  const score = (k: string) => fieldNumber(c.values[k]) ?? 10;
  return score('dex') <= score('str');
}

/** Zusatzschaden des Kampfrauschs für einen Nahkampfangriff mit Stärke („+2“), sonst leer. */
export function rageTerm(c: Character | null, it: SheetItem | null, ranged: boolean): string {
  if (!c || !raging(c) || !strengthMelee(c, it, ranged)) return '';
  const level = classLevel(c, 'barbarian');
  return level > 0 ? `+${rageDamage(level)}` : '';
}

/** Zusätzliche Waffenwürfel bei kritischem Treffer nach Barbarenstufe. */
export const brutalDice = (level: number): number =>
  level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0;

/** Brutaler kritischer Treffer als Ausdruck („1d12“): Würfel wie der erste im Schaden; null = keiner. */
export function brutalTerm(c: Character, damage: string): string | null {
  const count = brutalDice(classLevel(c, 'barbarian'));
  const die = parseDice(damage).find((t) => t.type === 'dice');
  if (!count || die?.type !== 'dice') return null;
  return formatTerm({ ...die, keep: null, sign: 1, count }, true);
}
