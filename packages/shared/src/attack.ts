import { parseDice, type RollResult, type RolledTerm } from './dice';
import type { QuickRoll } from './types';

/** Ergebnis eines Angriffswurfs gegen ein Ziel. `unknown` = Ziel ohne Rüstungsklasse. */
export type AttackOutcome = 'crit' | 'hit' | 'miss' | 'unknown';

/** Höchstzahl Ziele eines Angriffswurfs. */
export const ATTACK_MAX_TARGETS = 10;

export interface AttackTarget {
  tokenId: string;
  name: string;
  /** Rüstungsklasse des Ziels; Spieler sehen immer null. */
  ac: number | null;
  outcome: AttackOutcome;
  /** Ziel war für Spieler unsichtbar (verborgen/im Nebel): nur die SL sieht diesen Eintrag. */
  secret?: boolean;
}

export interface AttackResult {
  targets: AttackTarget[];
  /** Schadenswurf (nur bei mindestens einem Treffer); bei Krit mit doppelten Würfeln. */
  damage: RollResult | null;
  crit: boolean;
}

/** Trifft der Wurf? Natürliche 20 trifft immer kritisch, natürliche 1 nie. */
export function attackOutcome(total: number, nat: 20 | 1 | null, ac: number | null): AttackOutcome {
  if (nat === 20) return 'crit';
  if (nat === 1) return 'miss';
  if (ac === null) return 'unknown';
  return total >= ac ? 'hit' : 'miss';
}

/**
 * Gewürfelter W20 eines Angriffs: genau ein Würfelterm W20 mit genau einem gezählten Würfel
 * (auch Vorteil/Nachteil), sonst null. Ohne echten W20 gibt es keinen Vergleich mit der RK,
 * sonst ließe sich die RK mit festen Werten erfragen.
 */
export function attackD20(r: RollResult): number | null {
  const dice = r.terms.filter((t): t is Extract<RolledTerm, { type: 'dice' }> => t.type === 'dice');
  if (dice.length !== 1 || dice[0]!.sides !== 20) return null;
  const kept = dice[0]!.rolls.filter((d) => d.kept);
  return kept.length === 1 ? kept[0]!.value : null;
}

/** Ziele, auf die der Schaden wirkt. */
export function damagedTargets(a: AttackResult): AttackTarget[] {
  return a.targets.filter((x) => x.outcome !== 'miss');
}

/** Rüstungsklasse aus Bogenwerten (Feld `ac`), sonst null. */
export function acFromValues(values: Record<string, unknown>): number | null {
  const raw = values['ac'];
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Kritischer Treffer: alle Würfel doppelt (`1d8+3` → `2d8+3`). */
export function critExpression(input: string): string {
  const out = parseDice(input)
    .map((t) => {
      const sign = t.sign < 0 ? '-' : '+';
      if (t.type === 'number') return `${sign}${t.value}`;
      const keep = t.keep ? `${t.keep.mode === 'high' ? 'kh' : 'kl'}${t.keep.count * 2}` : '';
      return `${sign}${t.count * 2}d${t.sides}${keep}`;
    })
    .join('');
  return out.startsWith('+') ? out.slice(1) : out;
}

/** Würfelt der Ausdruck einen W20 (Angriffswurf möglich)? */
export function hasD20(expression: string): boolean {
  return /(^|[^0-9])\d*[dw]20(?!\d)/i.test(expression);
}

/**
 * Schadenswurf zum Schnellwurf `i`: Monster-/Kreatur-Bögen legen Angriff und Schaden
 * als Paar an („Krummsäbel“, „Krummsäbel ⚔“). Nur für Würfe mit W20.
 */
export function pairedDamage(rolls: readonly QuickRoll[], i: number): string | undefined {
  const q = rolls[i];
  const next = rolls[i + 1];
  if (!q || !next || !hasD20(q.expression) || q.label.endsWith('⚔')) return undefined;
  return next.label.endsWith('⚔') ? next.expression : undefined;
}
