import type { RollTrait } from './traits';
import { CodedError } from './errors';
import type { LuckUse } from './luck';
import type { PercentMark } from './percent';

/**
 * Würfel-Parser für Ausdrücke wie `2d6+3`, `W20`, `d%`, `4d6kh3`, `3d6!`, `2d6r1`, `6d10>=8`, `(d8+3)*2`,
 * `d100b1` (Bonuswürfel), `d100p2` (Strafwürfel).
 * "w" wird wie "d" behandelt (deutsche Schreibweise). Regeln eines Würfels wirken immer in der
 * Folge Wiederwurf, Explodieren, Behalten, Erfolge zählen, egal wie sie geschrieben sind.
 */

export const MAX_DICE = 100;
export const MAX_SIDES = 1000;
export const MAX_TERMS = 20;
/** Höchstens so viele Zusatzwürfel durch Explodieren je Wurf. */
export const MAX_EXPLOSIONS = 100;
/** Höchstzahl Bonus- bzw. Strafwürfel (Call of Cthulhu). */
export const TENS_MAX = 2;
const MAX_NUMBER = 1_000_000;

export type Keep = { mode: 'high' | 'low'; count: number } | null;

export type CompareOp = '>=' | '<=' | '>' | '<' | '=';

/** Zählt Würfel, deren Augen passen, statt sie zu addieren. */
export interface SuccessRule {
  op: CompareOp;
  value: number;
}

/** Zusätzliche Zehnerwürfel beim W100: Bonus = niedrigstes, Strafe = höchstes Ergebnis zählt. */
export interface TensRule {
  mode: 'bonus' | 'penalty';
  count: number;
}

export interface DiceTerm {
  type: 'dice';
  sign: 1 | -1;
  count: number;
  sides: number;
  keep: Keep;
  /** Höchste Augenzahl wirft einen weiteren Würfel. */
  explode?: true;
  /** Augen bis zu diesem Wert werden einmal neu gewürfelt. */
  reroll?: number;
  success?: SuccessRule;
  tens?: TensRule;
  /** Malnehmen (`2d6*2`, aufgelöste Klammern); fehlt = 1. */
  factor?: number;
}

export interface NumberTerm {
  type: 'number';
  sign: 1 | -1;
  value: number;
}

export type Term = DiceTerm | NumberTerm;

export interface RolledDie {
  value: number;
  kept: boolean;
  /** Durch einen Wiederwurf ersetzt. */
  rerolled?: true;
  /** Zusatzwürfel durch Explodieren. */
  extra?: true;
  /** Nur beim Erfolge-Zählen: passt der gezählte Würfel? */
  success?: boolean;
}

export interface RolledDiceTerm extends DiceTerm {
  rolls: RolledDie[];
  /** Augensumme bzw. Zahl der Erfolge, noch ohne `factor` und Vorzeichen. */
  subtotal: number;
}

export type RolledTerm = RolledDiceTerm | NumberTerm;

export interface RollResult {
  expression: string;
  terms: RolledTerm[];
  total: number;
  /** W20 mit Inspiration bzw. Glücksmarke neu gewürfelt, oder Bardische Inspiration addiert. */
  luck?: LuckUse;
  /** Prozentwurf vom Bogen (Call of Cthulhu, Delta Green). */
  percent?: PercentMark;
  /** Augen vom Spieler eingetragen (echte Würfel, hand.ts). */
  hand?: true;
  /** Merkmale, die in den Wurf eingriffen (Magieresistenz, Halblingsglück …). */
  traits?: RollTrait[];
}

export class DiceError extends CodedError {}

/** Zufallsfunktion: liefert eine Ganzzahl in [1, sides]. */
export type Rng = (sides: number) => number;

const HEAD_RE = /^(\d*)[dw](\d+|%)/;
const RULE_RE = /(!)|r(\d+)|(kh|kl|k)(\d+)|(>=|<=|>|<|=)(\d+)|([bp])(\d+)/y;

export function normalizeExpression(input: string): string {
  return input
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[×·]/g, '*')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/−/g, '-')
    .replace(/\+-/g, '-')
    .replace(/-\+/g, '-')
    .replace(/--/g, '+')
    .replace(/\+\+/g, '+');
}

type Rules = Pick<DiceTerm, 'keep' | 'explode' | 'reroll' | 'success' | 'tens'>;

/** Regeln hinter dem Würfel (`r1!kh3>=5`), jede höchstens einmal. */
function parseRules(text: string, part: string, count: number, sides: number): Rules {
  const unknown = () => new DiceError('diceUnknownPart', { part });
  let rules: Rules = { keep: null };
  let pos = 0;
  while (pos < text.length) {
    RULE_RE.lastIndex = pos;
    const m = RULE_RE.exec(text);
    if (!m) throw unknown();
    pos = RULE_RE.lastIndex;
    if (m[1]) {
      if (rules.explode) throw unknown();
      rules = { ...rules, explode: true };
    } else if (m[2]) {
      const reroll = Number(m[2]);
      if (rules.reroll !== undefined) throw unknown();
      if (reroll < 1 || reroll >= sides) throw new DiceError('diceReroll', { max: sides - 1 });
      rules = { ...rules, reroll };
    } else if (m[3]) {
      const n = Number(m[4]);
      if (rules.keep) throw unknown();
      if (n < 1 || n > count) throw new DiceError('diceKeep');
      rules = { ...rules, keep: { mode: m[3] === 'kl' ? 'low' : 'high', count: n } };
    } else if (m[7]) {
      const n = Number(m[8]);
      // Nur am einzelnen W100 und ohne weitere Regeln.
      if (count !== 1 || sides !== 100 || m[0].length !== text.length || n < 1 || n > TENS_MAX)
        throw new DiceError('diceTens', { max: TENS_MAX });
      rules = { ...rules, tens: { mode: m[7] === 'b' ? 'bonus' : 'penalty', count: n } };
    } else {
      const value = Number(m[6]);
      if (rules.success) throw unknown();
      if (value < 1 || value > sides) throw new DiceError('diceSuccess', { max: sides });
      rules = { ...rules, success: { op: m[5] as CompareOp, value } };
    }
  }
  return rules;
}

function parseAtom(part: string): Term {
  if (/^\d+$/.test(part)) {
    const value = Number(part);
    if (value > MAX_NUMBER) throw new DiceError('diceNumberTooBig');
    return { type: 'number', sign: 1, value };
  }
  const m = HEAD_RE.exec(part);
  if (!m) throw new DiceError('diceUnknownPart', { part });
  const count = m[1] ? Number(m[1]) : 1;
  const sides = m[2] === '%' ? 100 : Number(m[2]);
  if (count < 1 || count > MAX_DICE) throw new DiceError('diceCount', { max: MAX_DICE });
  if (sides < 2 || sides > MAX_SIDES) throw new DiceError('diceSides', { max: MAX_SIDES });
  const rules = parseRules(part.slice(m[0].length), part, count, sides);
  return { type: 'dice', sign: 1, count, sides, ...rules };
}

/** Term mit einer festen Zahl malnehmen (Klammern werden dabei ausmultipliziert). */
function scaleTerm(t: Term, by: number): Term {
  const sign = by < 0 ? (t.sign === 1 ? -1 : 1) : t.sign;
  const factor = Math.abs(by) * (t.type === 'number' ? t.value : (t.factor ?? 1));
  if (factor > MAX_NUMBER) throw new DiceError('diceNumberTooBig');
  if (t.type === 'number') return { ...t, sign, value: factor };
  const { factor: _old, ...rest } = t;
  return factor === 1 ? { ...rest, sign } : { ...rest, sign, factor };
}

/** Wert, wenn alle Terme feste Zahlen sind, sonst null. */
function constantOf(terms: readonly Term[]): number | null {
  let sum = 0;
  for (const t of terms) {
    if (t.type !== 'number') return null;
    sum += t.sign * t.value;
  }
  return sum;
}

function multiply(a: Term[], b: Term[]): Term[] {
  const right = constantOf(b);
  if (right !== null) return a.map((t) => scaleTerm(t, right));
  const left = constantOf(a);
  if (left !== null) return b.map((t) => scaleTerm(t, left));
  throw new DiceError('diceMultiply');
}

/** Rekursiver Abstieg: Summe → Produkt → Klammer, Zahl oder Würfel. */
function parseTerms(expr: string): Term[] {
  let pos = 0;

  const factor = (): Term[] => {
    if (expr[pos] === '(') {
      pos++;
      const inner = sum();
      if (expr[pos] !== ')') throw new DiceError('diceBrackets');
      pos++;
      return inner;
    }
    const part = /^[^+\-*()]+/.exec(expr.slice(pos))?.[0];
    if (!part) throw new DiceError('diceBadExpr');
    pos += part.length;
    return [parseAtom(part)];
  };

  const product = (): Term[] => {
    let terms = factor();
    while (expr[pos] === '*') {
      pos++;
      terms = multiply(terms, factor());
    }
    return terms;
  };

  const sum = (): Term[] => {
    const terms: Term[] = [];
    do {
      const minus = expr[pos] === '-';
      if (minus || expr[pos] === '+') pos++;
      const next = product();
      terms.push(...(minus ? next.map((t) => scaleTerm(t, -1)) : next));
    } while (expr[pos] === '+' || expr[pos] === '-');
    return terms;
  };

  const terms = sum();
  if (pos < expr.length) throw new DiceError(expr[pos] === ')' ? 'diceBrackets' : 'diceBadExpr');
  return terms;
}

export function parseDice(input: string): Term[] {
  const expr = normalizeExpression(input);
  if (!expr) throw new DiceError('diceEmpty');
  if (!/^[0-9dwkhlrbp%!<>=*()+-]+$/.test(expr)) throw new DiceError('diceBadChars');
  const terms = parseTerms(expr);
  if (terms.length > MAX_TERMS) throw new DiceError('diceTooManyTerms', { max: MAX_TERMS });
  const dice = terms.reduce((n, t) => n + (t.type === 'dice' ? t.count : 0), 0);
  if (dice > MAX_DICE) throw new DiceError('diceTooManyDice', { max: MAX_DICE });
  return terms;
}

/** Term wieder als Ausdruck, z. B. `+2d6r1*2`; `first` lässt das Plus weg. */
export function formatTerm(t: Term, first: boolean): string {
  const sign = t.sign < 0 ? '-' : first ? '' : '+';
  if (t.type === 'number') return `${sign}${t.value}`;
  const reroll = t.reroll === undefined ? '' : `r${t.reroll}`;
  const keep = t.keep ? `k${t.keep.mode === 'high' ? 'h' : 'l'}${t.keep.count}` : '';
  const success = t.success ? `${t.success.op}${t.success.value}` : '';
  const factor = t.factor === undefined ? '' : `*${t.factor}`;
  const tens = t.tens ? `${t.tens.mode === 'bonus' ? 'b' : 'p'}${t.tens.count}` : '';
  return `${sign}${t.count}d${t.sides}${tens}${reroll}${t.explode ? '!' : ''}${keep}${success}${factor}`;
}

/** Würfel ohne jede Zusatzregel (nur Anzahl und Seiten)? */
export const isPlainDice = (t: DiceTerm): boolean =>
  !t.keep &&
  !t.explode &&
  t.reroll === undefined &&
  !t.success &&
  !t.tens &&
  t.factor === undefined;

function meets(value: number, { op, value: goal }: SuccessRule): boolean {
  switch (op) {
    case '>=':
      return value >= goal;
    case '<=':
      return value <= goal;
    case '>':
      return value > goal;
    case '<':
      return value < goal;
    case '=':
      return value === goal;
  }
}

/** Ein Würfel samt ersetztem Wurf und Zusatzwürfeln durch Explodieren. */
function throwDie(t: DiceTerm, rng: Rng, mayExplode: () => boolean): RolledDie[] {
  const thrown: RolledDie[] = [];
  let value = rng(t.sides);
  if (t.reroll !== undefined && value <= t.reroll) {
    thrown.push({ value, kept: false, rerolled: true });
    value = rng(t.sides);
  }
  thrown.push({ value, kept: true });
  while (t.explode && value === t.sides && mayExplode()) {
    value = rng(t.sides);
    thrown.push({ value, kept: true, extra: true });
  }
  return thrown;
}

const sumKept = (rolls: readonly RolledDie[]): number =>
  rolls.reduce((s, d) => s + (d.kept ? d.value : 0), 0);

/** Behalten-Regel: ein Würfel zählt oder entfällt immer zusammen mit seinen Zusatzwürfeln. */
function applyKeep(groups: readonly RolledDie[][], keep: Keep): RolledDie[] {
  if (!keep) return groups.flat();
  const order = groups
    .map((g, i) => ({ v: sumKept(g), i }))
    .sort((a, b) => (keep.mode === 'high' ? b.v - a.v : a.v - b.v) || a.i - b.i);
  const kept = new Set(order.slice(0, keep.count).map((g) => g.i));
  return groups.flatMap((g, i) => (kept.has(i) ? g : g.map((d) => ({ ...d, kept: false }))));
}

/** W100 mit zusätzlichen Zehnerwürfeln: jedes Ergebnis mit demselben Einer, eins zählt. */
function throwTens({ mode, count }: TensRule, rng: Rng): RolledDie[] {
  const unit = rng(10) % 10;
  // 00 und 0 ergeben 100.
  const values = Array.from({ length: count + 1 }, () => (rng(10) % 10) * 10 + unit || 100);
  const best = values.indexOf(mode === 'bonus' ? Math.min(...values) : Math.max(...values));
  return values.map((value, i) => ({ value, kept: i === best }));
}

/** Würfelt einen Term; `mayExplode` gibt die noch erlaubten Zusatzwürfel frei. */
function rollTerm(t: DiceTerm, rng: Rng, mayExplode: () => boolean): RolledDiceTerm {
  if (t.tens) {
    const rolls = throwTens(t.tens, rng);
    return { ...t, rolls, subtotal: sumKept(rolls) };
  }
  const groups = Array.from({ length: t.count }, () => throwDie(t, rng, mayExplode));
  const { success } = t;
  const kept = applyKeep(groups, t.keep);
  const rolls = success
    ? kept.map((d) => (d.kept ? { ...d, success: meets(d.value, success) } : d))
    : kept;
  const subtotal = success ? rolls.filter((d) => d.success).length : sumKept(rolls);
  return { ...t, rolls, subtotal };
}

/** Gesamtergebnis der gewürfelten Terme. */
export const sumTerms = (terms: readonly RolledTerm[]): number =>
  terms.reduce(
    (sum, t) => sum + t.sign * (t.type === 'number' ? t.value : t.subtotal * (t.factor ?? 1)),
    0,
  );

export function rollDice(input: string, rng: Rng): RollResult {
  let explosions = 0;
  const mayExplode = () => explosions++ < MAX_EXPLOSIONS;
  const terms = parseDice(input).map((t): RolledTerm =>
    t.type === 'number' ? t : rollTerm(t, rng, mayExplode),
  );
  return { expression: normalizeExpression(input), terms, total: sumTerms(terms) };
}

const isDice = (t: RolledTerm): t is RolledDiceTerm => t.type === 'dice';

/** Ist das Ergebnis eine Zahl von Erfolgen (alle Würfel zählen Erfolge)? */
export function countsSuccesses(r: RollResult): boolean {
  const dice = r.terms.filter(isDice);
  return dice.length > 0 && dice.every((t) => t.success);
}

/** Augen des einzigen gezählten Würfels (Zusatzwürfel durch Explodieren stören nicht), sonst null. */
export function singleDie(t: RolledDiceTerm): number | null {
  const kept = t.rolls.filter((d) => d.kept && !d.extra);
  return kept.length === 1 ? kept[0]!.value : null;
}

/** Kurze, lesbare Beschreibung, z. B. "2d6+3 → [4, 2] + 3 = 9". */
export function describeRoll(r: RollResult): string {
  const parts = r.terms.map((t, i) => {
    const sign = t.sign === -1 ? '- ' : i === 0 ? '' : '+ ';
    if (t.type === 'number') return `${sign}${t.value}`;
    const dice = t.rolls.map((d) => (d.kept ? `${d.value}` : `~${d.value}~`)).join(', ');
    return `${sign}[${dice}]${t.factor === undefined ? '' : ` × ${t.factor}`}`;
  });
  return `${r.expression} → ${parts.join(' ')} = ${r.total}`;
}

/* ---------- Deutsche Klartext-Beschreibungen fürs Protokoll ---------- */

/** Würfelausdruck in deutscher Schreibweise, z. B. "2d6+3" → "2W6+3", "d%" → "W100". */
export function germanExpression(expression: string): string {
  return expression.replace(/[dw]%/gi, 'W100').replace(/[dw]/gi, 'W');
}

const KEEP_DE = {
  high: { one: 'der höchste', many: 'höchsten' },
  low: { one: 'der niedrigste', many: 'niedrigsten' },
} as const;

const SUCCESS_DE: Record<CompareOp, string> = {
  '>=': 'ab',
  '>': 'über',
  '<=': 'bis',
  '<': 'unter',
  '=': 'bei genau',
};

/** Beschreibt einen Würfelterm, z. B. "4W6, die 3 höchsten zählen". */
export function describeTerm(t: DiceTerm): string {
  const parts = [`${t.count > 1 ? t.count : ''}W${t.sides}`];
  if (t.reroll !== undefined)
    parts.push(`${t.reroll > 1 ? `1 bis ${t.reroll}` : '1'} wird einmal neu gewürfelt`);
  if (t.explode) parts.push(`${t.sides} würfelt weiter`);
  if (t.keep) {
    const { one, many } = KEEP_DE[t.keep.mode];
    const n = t.keep.count;
    parts.push(n === 1 ? `${one} zählt` : `die ${n} ${many} zählen`);
  }
  if (t.success) parts.push(`Erfolg ${SUCCESS_DE[t.success.op]} ${t.success.value}`);
  if (t.tens) {
    const n = t.tens.count;
    const kind = t.tens.mode === 'bonus' ? 'Bonuswürfel' : 'Strafwürfel';
    parts.push(
      `${n} ${kind}, ${t.tens.mode === 'bonus' ? 'niedrigster' : 'höchster'} Zehner zählt`,
    );
  }
  if (t.factor !== undefined) parts.push(`mal ${t.factor}`);
  return parts.join(', ');
}

export type SuccessLevel = 'extreme' | 'hard' | 'regular' | 'failure' | 'fumble';

/**
 * Prozentwurf gegen einen Zielwert (Call of Cthulhu / Delta Green):
 * extrem ≤ Ziel/5, schwer ≤ Ziel/2, Erfolg ≤ Ziel, sonst Misserfolg; 100 ist immer ein Patzer.
 */
export function percentileOutcome(total: number, target: number): SuccessLevel {
  if (total >= 100 || (target < 50 && total >= 96)) return 'fumble';
  if (total <= Math.floor(target / 5)) return 'extreme';
  if (total <= Math.floor(target / 2)) return 'hard';
  if (total <= target) return 'regular';
  return 'failure';
}

/** Wurf gegen einen Zielwert: Erfolgsstufen nur beim W100, sonst (eigene Vorlagen) nur ja/nein. */
export function targetOutcome(r: RollResult, target: number): SuccessLevel {
  if (r.terms.some((t) => t.type === 'dice' && t.sides === 100))
    return percentileOutcome(r.total, target);
  return r.total <= target ? 'regular' : 'failure';
}

/** Natürliche 20 bzw. 1 bei einem einzelnen W20 (z. B. "W20+3"). */
export function naturalD20(r: RollResult): 20 | 1 | null {
  const [term, ...others] = r.terms.filter(isDice);
  if (!term || others.length > 0 || term.sides !== 20) return null;
  const v = singleDie(term);
  return v === 20 ? 20 : v === 1 ? 1 : null;
}

export type Advantage = 'normal' | 'advantage' | 'disadvantage';

/**
 * Vorteil/Nachteil: der erste einzelne W20 wird zu 2W20, höherer bzw. niedrigerer zählt.
 * Ausdrücke ohne einzelnen W20 bleiben unverändert.
 */
export function applyAdvantage(expression: string, mode: Advantage): string {
  if (mode === 'normal') return expression;
  const keep = mode === 'advantage' ? 'kh1' : 'kl1';
  return expression.replace(
    /(^|[+\-*(\s])1?[dw]20(?![0-9%k])/i,
    (_m, pre: string) => `${pre}2d20${keep}`,
  );
}
