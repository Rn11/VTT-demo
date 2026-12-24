import type { Advantage } from './dice';
import { fieldNumber, type SheetField } from './sheets';
import { expressionAdvantage, withAdvantage } from './advantage';
import { rulesOf, type Edition } from './edition';

/**
 * Erschöpfung (D&D 5e, SRD 5.1), Feld `exhaustion` im Bogen. Stufen wirken kumulativ:
 * 1 Nachteil bei Attributswürfen, 2 Bewegung halbiert, 3 Nachteil bei Angriffen und
 * Rettungswürfen, 4 TP-Maximum halbiert, 5 Bewegung 0, 6 Tod.
 * Regelstand 2024 (SRD 5.2.1): je Stufe −2 auf W20-Prüfungen und −1,5 m Bewegung, 6 Tod.
 */

export const EXHAUSTION_MAX = 6;
export const EXHAUSTION_CHECKS = 1;
export const EXHAUSTION_SPEED_HALF = 2;
export const EXHAUSTION_ATTACKS_SAVES = 3;
export const EXHAUSTION_HP_HALF = 4;
export const EXHAUSTION_SPEED_ZERO = 5;
export const EXHAUSTION_DEAD = 6;

/** Würfe, die Erschöpfung behindert: Attributswurf (inkl. Fertigkeit, Initiative), Angriff, Rettung. */
export type ExhaustionRoll = 'check' | 'attack' | 'save';

/** Wirkung je Stufe (für Anzeige), aufsteigend. */
export const EXHAUSTION_EFFECTS = [
  'checks',
  'speedHalf',
  'attacksSaves',
  'hpHalf',
  'speedZero',
  'dead',
] as const;
export type ExhaustionEffect = (typeof EXHAUSTION_EFFECTS)[number];

type Values = Readonly<Record<string, unknown>> | undefined;

/** Erschöpfungsstufe 0–6 aus Bogenwerten (fehlend/ungültig = 0). */
export function exhaustionLevel(values: Values): number {
  const n = fieldNumber(values?.['exhaustion']);
  if (n === null || n <= 0) return 0;
  return Math.min(EXHAUSTION_MAX, Math.floor(n));
}

/** Aktive Wirkungen einer Stufe (Tabelle von 2014). */
export function exhaustionEffects(level: number): ExhaustionEffect[] {
  return EXHAUSTION_EFFECTS.slice(0, Math.max(0, Math.min(EXHAUSTION_MAX, level)));
}

/** Nachteil durch Erschöpfung bei diesem Wurf? */
export function exhaustionDisadvantage(
  edition: Edition,
  level: number,
  kind: ExhaustionRoll,
): boolean {
  if (rulesOf(edition).exhaustion) return false;
  return level >= (kind === 'check' ? EXHAUSTION_CHECKS : EXHAUSTION_ATTACKS_SAVES);
}

/** Abzug auf W20-Prüfungen (2024) als Teil des Würfelausdrucks, sonst leer. */
export function exhaustionTerm(edition: Edition, level: number): string {
  const per = rulesOf(edition).exhaustion?.roll ?? 0;
  return per && level > 0 ? `-${per * level}` : '';
}

/** Verlorene Bewegung in Metern (2024), sonst 0. */
export const exhaustionSpeedLoss = (edition: Edition, level: number): number =>
  (rulesOf(edition).exhaustion?.speed ?? 0) * level;

/**
 * Modus für einen Wurf: Nachteil durch Erschöpfung (oder `extra`, z. B. Rüstung bei Heimlichkeit)
 * hebt Vorteil auf. Mehrere Nachteile zählen wie einer.
 */
export function exhaustionMode(
  edition: Edition,
  base: Advantage,
  level: number,
  kind: ExhaustionRoll,
  extra = false,
): Advantage {
  if (!extra && !exhaustionDisadvantage(edition, level, kind)) return base;
  return base === 'advantage' ? 'normal' : 'disadvantage';
}

/** Bewegungsrate mit Erschöpfung (Stufe 2 halbiert, ab 5 null; 2024: Abzug je Stufe). */
export function exhaustionSpeed(edition: Edition, speed: number, level: number): number {
  if (rulesOf(edition).exhaustion)
    return Math.max(0, Math.round((speed - exhaustionSpeedLoss(edition, level)) * 10) / 10);
  if (level >= EXHAUSTION_SPEED_ZERO) return 0;
  if (level >= EXHAUSTION_SPEED_HALF) return Math.round((speed / 2) * 10) / 10;
  return speed;
}

/** TP-Maximum mit Erschöpfung (ab Stufe 4 halbiert, abgerundet, mindestens 1; 2024: bleibt). */
export function exhaustionHpMax(edition: Edition, hpMax: number, level: number): number {
  if (rulesOf(edition).exhaustion || level < EXHAUSTION_HP_HALF || hpMax <= 1) return hpMax;
  return Math.max(1, Math.floor(hpMax / 2));
}

/** Wirksames TP-Maximum aus Bogenwerten; null = kein Maximum eingetragen. */
export function effectiveHpMax(edition: Edition, values: Values): number | null {
  const max = fieldNumber(values?.['hpMax']);
  if (max === null) return null;
  return exhaustionHpMax(edition, max, exhaustionLevel(values));
}

/**
 * W20-Ausdruck mit Erschöpfung: Nachteil einbauen (gewählter Vorteil hebt sich auf) bzw. Abzug anhängen.
 * Ohne Wirkung bleibt der Ausdruck unverändert.
 */
export function exhaustedExpression(
  edition: Edition,
  expression: string,
  level: number,
  kind: ExhaustionRoll,
  extra = false,
): string {
  const term = exhaustionTerm(edition, level);
  if (!extra && !exhaustionDisadvantage(edition, level, kind)) return expression + term;
  return (
    withAdvantage(
      expression,
      exhaustionMode(edition, expressionAdvantage(expression), level, kind, extra),
    ) + term
  );
}

/**
 * TP nach Änderung der Erschöpfung: über dem (halbierten) Maximum = auf das Maximum senken.
 * Gibt nur die geänderten Felder zurück.
 */
export function exhaustionHpClamp(edition: Edition, values: Values): Record<string, number> {
  const max = effectiveHpMax(edition, values);
  const hp = fieldNumber(values?.['hp']);
  return max !== null && max > 0 && hp !== null && hp > max ? { hp: max } : {};
}

/** Art eines W20-Wurfs vom Bogenfeld: Rettungswurf (`save…`), sonst Attributswurf; kein W20 = undefined. */
export function sheetRollKind(field: Pick<SheetField, 'key' | 'roll'>): ExhaustionRoll | undefined {
  if (!field.roll || !/^1?d20(?![0-9])/i.test(field.roll)) return undefined;
  return /^save[A-Z]/.test(field.key) ? 'save' : 'check';
}
