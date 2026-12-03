import { parseDice, type Term } from './dice';
import type { Character, SheetItem } from './types';

/**
 * Zauberschaden skalieren: höherer Zauberplatz (je Grad über dem Zaubergrad) bzw. bei
 * Zaubertricks die Charakterstufe (5, 11, 17) addiert die Würfel aus `SheetItem.scale`.
 */

/** Stufen, ab denen Zaubertricks stärker werden (D&D 5e). */
export const CANTRIP_TIERS: readonly number[] = [5, 11, 17];
export const CHARACTER_LEVEL_MAX = 20;

/** Längster Skalierungsausdruck (z. B. „1d6“, „1d4+1“). */
export const SCALE_MAX_LENGTH = 50;

function termText(t: Term, first: boolean): string {
  const sign = t.sign < 0 ? '-' : first ? '' : '+';
  if (t.type === 'number') return `${sign}${t.value}`;
  const keep = t.keep ? `k${t.keep.mode === 'high' ? 'h' : 'l'}${t.keep.count}` : '';
  return `${sign}${t.count}d${t.sides}${keep}`;
}

/** Gleicher Würfel bzw. Zahl ohne Behalten und mit Plus → zusammenfassbar. */
const sameKind = (a: Term, b: Term): boolean =>
  a.sign === 1 &&
  b.sign === 1 &&
  (a.type === 'number'
    ? b.type === 'number'
    : b.type === 'dice' && !a.keep && !b.keep && a.sides === b.sides);

/**
 * `extra` `times`-mal zu `expression` addieren, gleiche Würfel und Zahlen zusammengefasst
 * („8d6“ + 2 × „1d6“ → „10d6“). Ungültige Ausdrücke bleiben unverändert.
 */
export function addDice(expression: string, extra: string | undefined, times: number): string {
  if (!extra || times <= 0) return expression;
  let base: Term[];
  let add: Term[];
  try {
    base = parseDice(expression);
    add = parseDice(extra);
  } catch {
    return expression;
  }
  const out = add.reduce<Term[]>((terms, x) => {
    const i = terms.findIndex((t) => sameKind(t, x));
    if (i < 0) {
      const scaled: Term =
        x.type === 'number' ? { ...x, value: x.value * times } : { ...x, count: x.count * times };
      return [...terms, scaled];
    }
    return terms.map((t, j): Term => {
      if (j !== i) return t;
      if (t.type === 'number' && x.type === 'number')
        return { ...t, value: t.value + x.value * times };
      if (t.type === 'dice' && x.type === 'dice') return { ...t, count: t.count + x.count * times };
      return t;
    });
  }, base);
  return out.map((t, i) => termText(t, i === 0)).join('');
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/**
 * Charakterstufe: Feld `level` (Shadowdark), sonst Summe der Zahlen in „Klasse & Stufe“
 * („Magier 5“, „Kämpfer 3 / Magier 2“ → 5). Unbekannt = 1.
 */
export function characterLevel(values: Character['values']): number {
  const own = num(values['level']);
  const fromClass =
    typeof values['class'] === 'string'
      ? (values['class'].match(/\d+/g) ?? []).reduce((sum, d) => sum + Number(d), 0)
      : 0;
  const level = own ?? (fromClass || 1);
  return Math.min(Math.max(level, 1), CHARACTER_LEVEL_MAX);
}

/** Wie oft die Zaubertrick-Würfel dazukommen (Stufe 5 → 1, 11 → 2, 17 → 3). */
export const cantripSteps = (level: number): number =>
  CANTRIP_TIERS.filter((tier) => level >= tier).length;

/**
 * Schadens-/Heilwurf eines Zaubers: Zaubertricks nach Charakterstufe, sonst nach gewähltem
 * Zauberplatz `slot` (Grad über dem Zaubergrad). Ohne `scale` der Grundwurf.
 */
export function spellRoll(
  c: Pick<Character, 'values'>,
  it: Pick<SheetItem, 'roll' | 'level' | 'scale'>,
  slot?: number,
): string {
  if (!it.roll || !it.scale || it.level === undefined) return it.roll;
  if (it.level === 0) return addDice(it.roll, it.scale, cantripSteps(characterLevel(c.values)));
  return addDice(it.roll, it.scale, (slot ?? it.level) - it.level);
}
