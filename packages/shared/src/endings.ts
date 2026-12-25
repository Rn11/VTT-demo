import { z } from 'zod';
import type { CombatEffect } from './combat';
import { kindOfSheet } from './caster-features';
import { rulesOf, type Edition } from './edition';
import { IMMUNE_CHARMED } from './reaction-features';
import { hasTrait } from './traits';
import { spellBaseName } from './buffs';
import { CONDITIONS, type Character, type Condition, type SheetItem, type Token } from './types';

/**
 * Zustände, die von selbst enden (D&D 5e, SRD 5.1 und 5.2.1): Schlaf und Hypnotisches Muster
 * brechen bei Schaden oder wenn jemand direkt daneben das Ziel mit seiner Aktion wachrüttelt. Im
 * Kampf hängt das am Effekt (`CombatEffect`), sonst als `TokenBreak` an der Figur.
 */

/** Zustand außerhalb des Kampfes, den Schaden oder Wachrütteln beendet. */
export interface TokenBreak {
  condition: Condition;
  /** Zauber oder Angriff, von dem er kommt. */
  name: string;
  fragile?: true;
  shake?: true;
  /** Nachricht, deren Schaden ihn nicht beendet (nur Server und SL). */
  cause?: string;
}

/** Kampfunfähig ist Teil dieser Zustände; dazu Bezauberung wie im Hypnotischen Muster. */
const HELPLESS: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned'];
export const incapacitates = (e: {
  condition?: Condition;
  shake?: boolean;
  deepen?: boolean;
}): boolean =>
  !!e.deepen ||
  (!!e.condition && HELPLESS.includes(e.condition)) ||
  (e.condition === 'charmed' && !!e.shake);

/** Kann die Figur gerade handeln? */
export const canAct = (conditions: readonly Condition[]): boolean =>
  !conditions.some((c) => c === 'dead' || HELPLESS.includes(c));

/** Lässt sich die Figur wachrütteln? `effects` = ihre Effekte im laufenden Kampf. */
export const canShake = (
  token: Pick<Token, 'breaks'>,
  effects: readonly CombatEffect[] = [],
): boolean => effects.some((e) => e.shake) || !!token.breaks?.some((b) => b.shake);

const SLEEP = /^(?:schlaf|sleep)$/;
export const isSleepSpell = (name: string): boolean => SLEEP.test(spellBaseName(name));

/** Schlaf nach TP (2014): Der Wurf ist ein Vorrat, es gibt keinen Rettungswurf. */
export const isSleepPool = (
  it: Pick<SheetItem, 'name' | 'roll'> & Partial<Pick<SheetItem, 'save'>>,
): boolean => !it.save && /[dw]\d/i.test(it.roll) && isSleepSpell(it.name);

/** Dauer des Schlafs in Runden (1 Minute). */
export const SLEEP_ROUNDS = 10;

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

const TRANCE = /(?:^|[\n:,;•*-])\s*Trance\b/iu;
const IMMUNE_EXHAUSTION =
  /^[ \t*_•-]*(?:Immun gegen Zustände|Zustandsimmunität(?:en)?|Immunität(?:en)?|Condition Immunit(?:y|ies)|Immunities)\b[^\n]*(?:erschöpf|exhaustion)/imu;

/** Magischer Schlaf wirkt nicht: Elfen, Untote und gegen Bezauberung Immune bzw. (2024) wer nicht schläft. */
export function sleepless(edition: Edition, c: Sheet | null | undefined): boolean {
  if (!c) return false;
  const features = String(c.values['features'] ?? '');
  if (TRANCE.test(features)) return true;
  if (rulesOf(edition).sleepless === 'exhaustion') return IMMUNE_EXHAUSTION.test(features);
  return hasTrait(c, 'feyAncestry') || kindOfSheet(c) === 'undead' || IMMUNE_CHARMED.test(features);
}

export interface Sleeper {
  id: string;
  hp: number;
}

/** Wen der Schlaf nach TP erfasst: die Schwächsten zuerst, solange der Vorrat reicht. */
export function fallAsleep(total: number, sleepers: readonly Sleeper[]): string[] {
  return [...sleepers]
    .sort((a, b) => a.hp - b.hp)
    .reduce<{ left: number; ids: string[] }>(
      ({ left, ids }, x) =>
        x.hp <= left ? { left: left - x.hp, ids: [...ids, x.id] } : { left: 0, ids },
      { left: total, ids: [] },
    ).ids;
}

/** Eintrag an der Figur aus einer Datei; der Auslöser bleibt zurück. */
export const tokenBreakSchema = z.object({
  condition: z.enum(CONDITIONS),
  name: z.string().max(60),
  fragile: z.literal(true).optional(),
  shake: z.literal(true).optional(),
});
