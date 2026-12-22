import { parseDice, percentileOutcome, type RollResult, type Rng, rollDice } from './dice';
import { sheetCount } from './rewards';
import type { Character } from './types';

/**
 * Stabilitätswürfe (Call of Cthulhu 7e, Delta Green): Prozentwurf gegen die aktuelle Stabilität
 * (STA/SAN). Verlust „Erfolg/Misserfolg“ (z. B. 0/1W6) würfelt der Server und zieht ihn vom Bogen ab.
 * CoC: Patzer = höchster Verlust; ≥ 5 auf einmal = vorübergehender Wahnsinn möglich (IN-Probe).
 * Delta Green: STA ≤ Bruchpunkt = Störung, neuer Bruchpunkt = STA − WIL.
 * 0 STA = dauerhaft wahnsinnig.
 */

/** Vorlagen mit Stabilität und deren Feld. */
const SANITY_FIELD: Record<string, string> = { coc7: 'san', deltagreen: 'san' };

/** Höchstlänge eines Verlust-Ausdrucks. */
export const SANITY_LOSS_MAX_LENGTH = 20;
/** Verlust ab dem (CoC) vorübergehender Wahnsinn droht. */
export const SANITY_TEMP_LOSS = 5;

export interface SanityLoss {
  /** Verlust bei bestandenem Wurf (z. B. „0“ oder „1“). */
  success: string;
  /** Verlust bei misslungenem Wurf (z. B. „1W6“). */
  fail: string;
}

/** Hinweise nach einem Verlust. */
export type SanityNote = 'temporary' | 'breakingPoint' | 'insane';

export interface SanityApplied {
  roll: RollResult;
  loss: number;
  sanAfter: number;
  notes: SanityNote[];
  /** Neuer Bruchpunkt (Delta Green), sonst undefined. */
  breakingPoint?: number;
}

/** Ist das Feld die Stabilität dieser Vorlage? */
export function isSanityCheck(templateId: string, field: string): boolean {
  return SANITY_FIELD[templateId] === field;
}

/**
 * Gültiger Verlust-Ausdruck (≥ 0)? Ohne Explodieren und Erfolge-Zählen, sonst hätte ein Patzer
 * keinen sinnvollen Höchstwert (`maxRoll`).
 */
export function validSanityLoss(expr: string): boolean {
  if (!expr.trim() || expr.length > SANITY_LOSS_MAX_LENGTH) return false;
  try {
    return parseDice(expr).every(
      (t) => t.sign === 1 && (t.type === 'number' || (!t.explode && !t.success)),
    );
  } catch {
    return false;
  }
}

/** Höchster Wert eines Ausdrucks (für Patzer). */
export function maxRoll(expr: string): RollResult {
  return rollDice(expr, (sides) => sides);
}

/**
 * Verlust würfeln und auf den Bogen rechnen. `total` = Prozentwurf, `target` = STA vorher.
 * Liefert neue Bogenwerte und das Ergebnis für das Protokoll.
 */
export function applySanity(
  c: Pick<Character, 'templateId' | 'values'>,
  loss: SanityLoss,
  total: number,
  target: number,
  rng: Rng,
): { values: Character['values']; result: SanityApplied } {
  const success = total <= target;
  const expr = success ? loss.success : loss.fail;
  const fumble = c.templateId === 'coc7' && percentileOutcome(total, target) === 'fumble';
  const roll = fumble ? maxRoll(expr) : rollDice(expr, rng);
  const lost = Math.max(0, roll.total);
  const sanAfter = Math.max(0, target - lost);
  const notes: SanityNote[] = [];
  let breakingPoint: number | undefined;
  if (c.templateId === 'coc7' && lost >= SANITY_TEMP_LOSS && sanAfter > 0) notes.push('temporary');
  if (c.templateId === 'deltagreen' && sanAfter > 0) {
    const bp = sheetCount(c.values['bp']);
    if (bp > 0 && sanAfter <= bp) {
      notes.push('breakingPoint');
      breakingPoint = Math.max(0, sanAfter - sheetCount(c.values['pow']));
    }
  }
  if (sanAfter === 0 && lost > 0) notes.push('insane');
  const field = SANITY_FIELD[c.templateId] ?? 'san';
  const values = {
    ...c.values,
    [field]: sanAfter,
    ...(breakingPoint !== undefined ? { bp: breakingPoint } : {}),
  };
  return {
    values,
    result: {
      roll,
      loss: lost,
      sanAfter,
      notes,
      ...(breakingPoint !== undefined ? { breakingPoint } : {}),
    },
  };
}
