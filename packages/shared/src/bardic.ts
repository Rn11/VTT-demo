import { z } from 'zod';
import type { RollResult, RolledDiceTerm, Rng } from './dice';
import { formatTerm, rollDice, sumTerms } from './dice';
import { attackD20 } from './attack';
import { parseClasses } from './levelup';
import { hasOwnRule, isRuleItem, ownRuleLevel } from './own-rules';
import { fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Bardische Inspiration (D&D 5e, SRD 5.1): Der Barde gibt einem anderen Spielercharakter als
 * Bonusaktion einen Würfel. Wer ihn hält, addiert ihn nach einem eigenen W20-Wurf; danach (oder
 * nach 10 Minuten bzw. einer Rast) ist er weg. Gehalten wird er im Bogen des Empfängers.
 */

/** Bogenfeld des gehaltenen Würfels (Seiten); fehlt oder 0 = keiner. */
export const BARDIC_KEY = 'bardicDie';
/** Bogenfeld der restlichen Spielzeit in Sekunden. */
export const BARDIC_LEFT_KEY = 'bardicLeft';
export const BARDIC_SECONDS = 600;
/** Reichweite in Metern (60 Fuß). */
export const BARDIC_RANGE_M = 18;
/** Ab dieser Bardenstufe frischt schon die kurze Rast auf („Quelle der Inspiration“). */
const FONT_LEVEL = 5;

const DICE = [6, 8, 10, 12] as const;
export type BardicDie = (typeof DICE)[number];

const NAME = /bardische inspiration|bardic inspiration/i;

type Sheet = Pick<Character, 'templateId' | 'values'>;

const isDie = (n: number | null): n is BardicDie =>
  (DICE as readonly (number | null)[]).includes(n);

/** Gehaltener Würfel, null = keiner. */
export function bardicDie(c: Sheet): BardicDie | null {
  const n = c.templateId === 'dnd5e' ? fieldNumber(c.values[BARDIC_KEY]) : null;
  return isDie(n) ? n : null;
}

export const clearedBardic: Readonly<Character['values']> = {
  [BARDIC_KEY]: 0,
  [BARDIC_LEFT_KEY]: 0,
};

/** Bardenstufe laut „Klasse & Stufe“, 0 = kein Barde. */
export const bardLevel = (c: Sheet): number =>
  c.templateId === 'dnd5e'
    ? Math.max(
        ownRuleLevel(c.values, 'bardicInspiration'),
        parseClasses(String(c.values['class'] ?? '')).reduce(
          (n, p) => (p.key === 'bard' ? n + p.level : n),
          0,
        ),
      )
    : 0;

export const bardicDieAt = (level: number): BardicDie =>
  level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6;

const isBardicItem = (it: SheetItem): boolean =>
  isRuleItem(it, ['bardicInspiration'], NAME) && it.usesMax !== null;

/** Übrige Nutzungen; null = Bogen zählt keine (dann entscheidet der Tisch). */
export function bardicUses(c: Pick<Character, 'items'>): number | null {
  const it = c.items.find(isBardicItem);
  return it ? (it.uses ?? 0) : null;
}

/** Eine Nutzung abbuchen (nach Prüfung von `bardicUses`). */
export function spendBardic(items: readonly SheetItem[]): SheetItem[] {
  const at = items.findIndex(isBardicItem);
  return items.map((it, i) => (i === at ? { ...it, uses: Math.max(0, (it.uses ?? 0) - 1) } : it));
}

/** Frischt dieser Eintrag bei der kurzen Rast auf? */
export const bardicOnShortRest = (c: Sheet, it: SheetItem): boolean =>
  isBardicItem(it) &&
  (hasOwnRule(c.values, 'fontOfInspiration') || (!it.refresh && bardLevel(c) >= FONT_LEVEL));

/** Würfel auf einen W20-Wurf addieren; null = kein W20-Wurf. */
export function addBardic(roll: RollResult, die: BardicDie, rng: Rng): RollResult | null {
  if (attackD20(roll) === null) return null;
  const term = rollDice(`1d${die}`, rng).terms[0] as RolledDiceTerm;
  const terms = [...roll.terms, term];
  return {
    ...roll,
    expression: roll.expression + formatTerm(term, false),
    terms,
    total: sumTerms(terms),
    luck: 'bardic',
  };
}

const id = z.string().min(1).max(64);

export const bardicMessages = [
  /** Bardische Inspiration geben (Bogen-IDs; Spieler nur mit eigenem Barden). */
  z.object({ type: z.literal('bardic.give'), as: id, targetId: id }),
] as const;
