import { parseDice, percentileOutcome, type RollResult, type Rng, rollDice } from './dice';
import { sheetCount } from './rewards';
import { OTHER_SKILLS, parseSkillLines } from './skill-lines';
import type { Character } from './types';

/**
 * Stabilitätswürfe (Call of Cthulhu 7e, Delta Green): Prozentwurf gegen die aktuelle Stabilität
 * (STA/SAN). Verlust „Erfolg/Misserfolg“ (z. B. 0/1W6) würfelt der Server und zieht ihn vom Bogen ab.
 * CoC: Patzer = höchster Verlust; ≥ 5 auf einmal = vorübergehender Wahnsinn möglich (IN-Probe,
 * weiter in madness.ts).
 * Delta Green: STA ≤ Bruchpunkt = Störung, neuer Bruchpunkt = STA − WIL; ≥ 5 auf einmal =
 * Kurzschluss (fliehen, erstarren, um sich schlagen). Abwälzen auf Bindungen: bonds.ts.
 * 0 STA = dauerhaft wahnsinnig.
 */

/** Vorlagen mit Stabilität und deren Feld. */
export const SANITY_FIELD: Readonly<Record<string, string>> = { coc7: 'san', deltagreen: 'san' };
const SANITY_CAP = 99;
const SAN_PER_POW = 5;
const MYTHOS = /^(cthulhu[- ])?mythos$/i;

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
export type SanityNote = 'temporary' | 'acute' | 'breakingPoint' | 'insane';

export interface SanityApplied {
  roll: RollResult;
  loss: number;
  sanAfter: number;
  notes: SanityNote[];
  /** Neuer Bruchpunkt (Delta Green), sonst undefined. */
  breakingPoint?: number;
  /** Bruchpunkt vor dem Wurf (Delta Green): gilt wieder, wenn Abwälzen den Verlust genug senkt. */
  bpBefore?: number;
  /** Stand vor dem Wurf (Delta Green): Der Verlust kann größer gewesen sein. */
  sanBefore?: number;
  /** Abgestumpft (Delta Green, adapt.ts): Der Wurf gelang ohne Rücksicht auf die Würfel. */
  adapted?: true;
  /** Auf eine Bindung abgewälzt (schon vom Verlust abgezogen). */
  bonded?: number;
  /** Ausgewürfelte Störung (madness-data.ts). */
  disorder?: string;
}

type SanityOutcome = Pick<SanityApplied, 'sanAfter' | 'notes' | 'breakingPoint'>;

/** Folgen eines Verlusts in Delta Green. */
export function dgSanity(before: number, loss: number, bp: number, pow: number): SanityOutcome {
  const sanAfter = Math.max(0, before - loss);
  if (sanAfter === 0) return { sanAfter, notes: loss > 0 ? ['insane'] : [] };
  const broken = loss > 0 && bp > 0 && sanAfter <= bp;
  return {
    sanAfter,
    notes: [
      ...(loss >= SANITY_TEMP_LOSS ? (['acute'] as const) : []),
      ...(broken ? (['breakingPoint'] as const) : []),
    ],
    ...(broken ? { breakingPoint: Math.max(0, sanAfter - pow) } : {}),
  };
}

function cocSanity(before: number, loss: number): SanityOutcome {
  const sanAfter = Math.max(0, before - loss);
  if (sanAfter === 0) return { sanAfter, notes: loss > 0 ? ['insane'] : [] };
  return { sanAfter, notes: loss >= SANITY_TEMP_LOSS ? ['temporary'] : [] };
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

/** Höchste Stabilität: Cthulhu 99 − Mythos-Wissen, Delta Green EN × 5. */
export function sanityMax(c: Pick<Character, 'templateId' | 'values'>): number {
  if (c.templateId === 'deltagreen') {
    const pow = sheetCount(c.values['pow']);
    return pow ? pow * SAN_PER_POW : SANITY_CAP;
  }
  const lines = parseSkillLines(c.values[OTHER_SKILLS]);
  return SANITY_CAP - (lines.find((x) => MYTHOS.test(x.name))?.value ?? 0);
}

/**
 * Gewonnene Stabilität (Belohnung) würfeln und auf den Bogen rechnen, höchstens bis `sanityMax`.
 * Bögen ohne Stabilität: null.
 */
export function gainSanity(
  c: Pick<Character, 'templateId' | 'values'>,
  expr: string,
  rng: Rng,
): { values: Character['values']; gain: number; sanAfter: number } | null {
  const field = SANITY_FIELD[c.templateId];
  if (!field) return null;
  const before = sheetCount(c.values[field]);
  const sanAfter = Math.max(before, Math.min(sanityMax(c), before + rollDice(expr, rng).total));
  return { values: { ...c.values, [field]: sanAfter }, gain: sanAfter - before, sanAfter };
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
  /** An diese Art Schrecken gewöhnt: gelingt immer. */
  adapted = false,
  /** Eigene Quelle für den Verlust bei misslungenem Wurf (echte Würfel). */
  failRng = rng,
): { values: Character['values']; result: SanityApplied } {
  const success = adapted || total <= target;
  const expr = success ? loss.success : loss.fail;
  const fumble = c.templateId === 'coc7' && percentileOutcome(total, target) === 'fumble';
  const roll = fumble ? maxRoll(expr) : rollDice(expr, success ? rng : failRng);
  const lost = Math.max(0, roll.total);
  const dg = c.templateId === 'deltagreen';
  const bpBefore = sheetCount(c.values['bp']);
  const { sanAfter, notes, breakingPoint } = dg
    ? dgSanity(target, lost, bpBefore, sheetCount(c.values['pow']))
    : cocSanity(target, lost);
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
      ...(adapted ? { adapted: true as const } : {}),
      ...(dg ? { bpBefore, sanBefore: target } : {}),
    },
  };
}
