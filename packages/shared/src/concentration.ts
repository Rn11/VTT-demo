import { rulesOf, type Edition } from './edition';
import type { Condition } from './types';

/**
 * Konzentration (D&D 5e): Ein Wirker hält höchstens einen Konzentrationszauber. Ein neuer beendet
 * den alten; Schaden verlangt einen KON-Rettungswurf gegen SG max(10, halber Schaden).
 */

/** Mindest-SG des Konzentrationswurfs. */
export const CONCENTRATION_DC_MIN = 10;

/** SG des Konzentrationswurfs nach `damage` Schaden. */
export function concentrationDc(edition: Edition, damage: number): number {
  const dc = Math.max(CONCENTRATION_DC_MIN, Math.floor(Math.max(0, damage) / 2));
  return Math.min(rulesOf(edition).concentrationDcMax, dc);
}

/** Erwähnt die Kurzinfo eines Zaubers Konzentration („9 m, Konzentration“ / „concentration“)? */
export function mentionsConcentration(text: string): boolean {
  return /konzentration|concentration/i.test(text);
}

/** Zustand, den ein Konzentrationszauber an einem Ziel gesetzt hat. */
export interface ConcentrationEffect {
  tokenId: string;
  condition: Condition;
}

/** Laufender Konzentrationszauber eines Wirkers (nur auf dem Server gespeichert). */
export interface Concentration {
  /** Name des Zaubers (Protokoll). */
  spell: string;
  /** Nachricht des Wirkens; Zustände aus deren Rettungswürfen hängen am Zauber. */
  messageId: string | null;
  /** Verdeckt gewirkt: Name bleibt SL-Wissen, Endnachricht nur für die SL. */
  hidden: boolean;
  /** Name der Kampfeffekte (wie in conditions.ts: bei verdeckten Würfen „?“). */
  effectName: string;
  effects: ConcentrationEffect[];
  /** Bereitgehaltener Zauber: Konzentration hält nur den Platz bis zum Auslösen. */
  held?: boolean;
}
