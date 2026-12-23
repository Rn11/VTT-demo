import { expressionAdvantage } from './advantage';
import { checkRoll, type CheckRoll } from './check';
import { rollDice } from './dice';
import { fieldNumber } from './sheets';
import { MARCH_SECONDS } from './march';
import { terrainFactor, type Terrain, type TravelLeg } from './travel';
import type { Character } from './types';

/**
 * Verirren: Wer führt, würfelt je Tagesmarsch einmal gegen den SG des schwersten Geländes.
 * D&D 5e Überlebenskunst, Shadowdark Weisheit, Mörk Borg Präsenz, Call of Cthulhu und
 * Delta Green die Fertigkeit „Orientierung“.
 */
const GUIDE_FIELD: Readonly<Record<string, string>> = {
  dnd5e: 'survival',
  shadowdark: 'wis',
  morkborg: 'presence',
};
const PERCENT_TEMPLATES: ReadonlySet<string> = new Set(['coc7', 'deltagreen']);
/** Frei benannte Fertigkeit im Bogen (deutsch oder englisch angelegt). */
const NAVIGATE = /^(orientierung|navigat)/i;
/** Grundwert der Fertigkeit ohne Eintrag. */
const NAVIGATE_BASE = 10;
/** In offenem Gelände fällt der Weg leichter. */
const OPEN_BONUS = 5;
const D20 = 20;
/** Nachteil in Punkten, nur zum Vergleichen. */
const DISADVANTAGE_WORTH = 5;

type Sheet = Pick<Character, 'templateId' | 'values' | 'items' | 'custom'>;

/** Ohne passenden Bogen: blanker W20. */
export const PLAIN_GUIDE: CheckRoll = { expression: 'd20', target: null };

/** Wurf zum Orientieren; null = Vorlage ohne passende Fertigkeit. */
export function guideRoll(c: Sheet): CheckRoll | null {
  if (PERCENT_TEMPLATES.has(c.templateId)) {
    const own = c.custom.find((f) => NAVIGATE.test(f.label.trim()));
    return { expression: 'd100', target: fieldNumber(own?.value) ?? NAVIGATE_BASE };
  }
  const key = GUIDE_FIELD[c.templateId];
  return key ? checkRoll(c, key) : null;
}

/** Aussicht auf Erfolg von 0 bis 1. */
function chance({ expression, target }: CheckRoll, dc: number): number {
  if (target !== null) return Math.min(1, Math.max(0, target / 100));
  // Lauter Einsen: 1 + Bonus.
  const least = rollDice(expression, () => 1).total;
  const worth = expressionAdvantage(expression) === 'disadvantage' ? DISADVANTAGE_WORTH : 0;
  return Math.min(1, Math.max(0, (D20 + least - worth - dc) / D20));
}

/** Wer sich am besten auskennt, führt; null = niemand hat einen passenden Bogen. */
export function bestGuide<T extends Sheet>(
  sheets: readonly T[],
  dc: number,
): { sheet: T; roll: CheckRoll } | null {
  return sheets.reduce<{ sheet: T; roll: CheckRoll; odds: number } | null>((best, sheet) => {
    const roll = guideRoll(sheet);
    if (!roll) return best;
    const odds = chance(roll, dc);
    return best && best.odds >= odds ? best : { sheet, roll, odds };
  }, null);
}

/** SG auf diesem Gelände; null = hier verirrt sich niemand (Straße, ausgeschaltet). */
export function lostDcOn(terrain: Terrain, dc: number): number | null {
  if (terrain === 'road') return null;
  const n = terrainFactor(terrain) > 1 ? dc : dc - OPEN_BONUS;
  return n > 0 ? n : null;
}

export interface LostRisk {
  /** Schwerster SG der Etappe. */
  dc: number;
  /** Felder (Index im Weg), auf denen man vom Weg abkommen kann. */
  at: number[];
}

/** Je 8 Stunden Weg eine Probe; Schlüssel = erstes Feld der Etappe. */
export function lostRisks(legs: readonly TravelLeg[], dc: number): Map<number, LostRisk> {
  const risks = new Map<number, LostRisk>();
  let walked = 0;
  let stage = -1;
  let first = 0;
  legs.forEach((leg, i) => {
    const now = Math.floor(walked / MARCH_SECONDS);
    if (now !== stage) [stage, first] = [now, i];
    walked += leg.seconds;
    const here = lostDcOn(leg.terrain, dc);
    if (here === null) return;
    const old = risks.get(first);
    risks.set(first, { dc: Math.max(here, old?.dc ?? 0), at: [...(old?.at ?? []), i] });
  });
  return risks;
}
