import { formatTerm, isPlainDice, parseDice, type Term } from './dice';
import { spellcastingModifier } from './reactions';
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

/** Gleicher Würfel bzw. Zahl ohne Zusatzregel und mit Plus → zusammenfassbar. */
const sameKind = (a: Term, b: Term): boolean =>
  a.sign === 1 &&
  b.sign === 1 &&
  (a.type === 'number'
    ? b.type === 'number'
    : b.type === 'dice' && isPlainDice(a) && isPlainDice(b) && a.sides === b.sides);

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
  return out.map((t, i) => formatTerm(t, i === 0)).join('');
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

/** Verborgener Bogenwert: Zauberstufe eines Monsters (der HG im Feld „Klasse“ ist keine Stufe). */
export const CASTER_LEVEL_KEY = 'casterLevel';

/** Stufe, nach der Zaubertricks wachsen. */
const cantripLevel = (values: Character['values']): number =>
  num(values[CASTER_LEVEL_KEY]) ?? characterLevel(values);

/** Wie oft die Zaubertrick-Würfel dazukommen (Stufe 5 → 1, 11 → 2, 17 → 3). */
export const cantripSteps = (level: number): number =>
  CANTRIP_TIERS.filter((tier) => level >= tier).length;

/** „1W8 + Zaubermodifikator“ in der Notiz. */
const OWN_MODIFIER =
  /\d[wd]\d+ ?(?:\+|plus) ?(?:deine?[mn]? |your )?(?:zauber(?:attributs)?modifikator|modifikator (?:deines|für das) zauber|spellcasting (?:ability )?modifier)/i;

/** Zaubermodifikator dazu, wenn die Notiz ihn nennt und im Wurf noch keine feste Zahl steht. */
function withOwnModifier(
  c: Pick<Character, 'values'>,
  it: Pick<SheetItem, 'roll'> & { note?: string },
): string {
  if (!OWN_MODIFIER.test(it.note ?? '')) return it.roll;
  const mod = spellcastingModifier(c.values);
  try {
    const terms = parseDice(it.roll);
    if (mod === 0 || terms.some((x) => x.type === 'number')) return it.roll;
    const add: Term = { type: 'number', sign: mod < 0 ? -1 : 1, value: Math.abs(mod) };
    return [...terms, add].map((x, i) => formatTerm(x, i === 0)).join('');
  } catch {
    return it.roll;
  }
}

/**
 * Schadens-/Heilwurf eines Zaubers: Zaubertricks nach Charakterstufe, sonst nach gewähltem
 * Zauberplatz `slot` (Grad über dem Zaubergrad). Ohne `scale` der Grundwurf. Nennt die Notiz den
 * Zaubermodifikator, kommt er vom Bogen dazu.
 */
export function spellRoll(
  c: Pick<Character, 'values'>,
  it: Pick<SheetItem, 'roll' | 'level' | 'scale'> & { note?: string },
  slot?: number,
): string {
  if (!it.roll) return it.roll;
  const roll = withOwnModifier(c, it);
  if (!it.scale || it.level === undefined) return roll;
  if (it.level === 0) return addDice(roll, it.scale, cantripSteps(cantripLevel(c.values)));
  return addDice(roll, it.scale, (slot ?? it.level) - it.level);
}
