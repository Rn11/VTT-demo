/**
 * Kleiner Rechner für berechnete Felder eigener Bogen-Vorlagen: Grundrechenarten, Klammern, Verweise
 * `@{schlüssel}` und wenige Funktionen. Bewusst eigener Parser statt `eval`: Formeln kommen von außen.
 */

export const FORMULA_MAX = 300;
/** Größere Beträge gelten als unbrauchbar (Feld bleibt leer). */
const RESULT_MAX = 1_000_000;
/** Gegen Rundungsfehler: 100 × 1.15 soll 115 ergeben, nicht 114. */
const EPSILON = 1e-9;
const floor = (x: number): number => Math.floor(x + EPSILON);
const ceil = (x: number): number => Math.ceil(x - EPSILON);

type Lookup = (key: string) => number;
type Node = (get: Lookup) => number;

export interface Formula {
  /** Schlüssel der verwendeten Felder, jeder einmal. */
  refs: readonly string[];
  /** Ergebnis abgerundet; null = nicht berechenbar (z. B. geteilt durch 0). */
  run: (get: Lookup) => number | null;
}

const FUNCTIONS: ReadonlyMap<string, { args: number; run: (values: number[]) => number }> = new Map(
  Object.entries({
    // `args`: genaue Anzahl, 0 = zwei oder mehr. `min(1,5)` ist so ein Fehler statt still 1,5.
    min: { args: 0, run: (v: number[]) => Math.min(...v) },
    max: { args: 0, run: (v: number[]) => Math.max(...v) },
    floor: { args: 1, run: ([x]: number[]) => floor(x!) },
    abrunden: { args: 1, run: ([x]: number[]) => floor(x!) },
    ceil: { args: 1, run: ([x]: number[]) => ceil(x!) },
    aufrunden: { args: 1, run: ([x]: number[]) => ceil(x!) },
    round: { args: 1, run: ([x]: number[]) => Math.round(x!) },
    runden: { args: 1, run: ([x]: number[]) => Math.round(x!) },
  }),
);

const REF = /@\{([^{}]+)\}/g;
/** Komma direkt zwischen Ziffern ist ein Dezimalkomma, sonst trennt es wie `;`. */
const TOKEN = /\s*(?:(\d+(?:[.,]\d+)?)|@\{([^{}]+)\}|([a-z]+)|([-+*/(),;]))/iy;

type Token = { type: 'number'; value: number } | { type: 'ref' | 'name' | 'sign'; value: string };

function tokenize(source: string): Token[] | null {
  const text = source.replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').trimEnd();
  const tokens: Token[] = [];
  let pos = 0;
  while (pos < text.length) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(text);
    if (!m) return null;
    pos = TOKEN.lastIndex;
    if (m[1]) tokens.push({ type: 'number', value: Number(m[1].replace(',', '.')) });
    else if (m[2]) tokens.push({ type: 'ref', value: m[2] });
    else if (m[3]) tokens.push({ type: 'name', value: m[3].toLowerCase() });
    else tokens.push({ type: 'sign', value: m[4]! });
  }
  return tokens;
}

class FormulaError extends Error {}

/** Rekursiver Abstieg: Summe → Produkt → Vorzeichen → Wert. */
class Parser {
  private pos = 0;
  constructor(private readonly tokens: readonly Token[]) {}

  parse(): Node {
    const node = this.sum();
    if (this.pos < this.tokens.length) throw new FormulaError();
    return node;
  }

  private take(...signs: string[]): string | null {
    const next = this.tokens[this.pos];
    if (next?.type !== 'sign' || !signs.includes(next.value)) return null;
    this.pos += 1;
    return next.value;
  }

  private expect(sign: string): void {
    if (!this.take(sign)) throw new FormulaError();
  }

  private sum(): Node {
    let left = this.product();
    for (let op = this.take('+', '-'); op; op = this.take('+', '-')) {
      const [a, b, sign] = [left, this.product(), op === '+' ? 1 : -1];
      left = (get) => a(get) + sign * b(get);
    }
    return left;
  }

  private product(): Node {
    let left = this.unary();
    for (let op = this.take('*', '/'); op; op = this.take('*', '/')) {
      const [a, b] = [left, this.unary()];
      left = op === '*' ? (get) => a(get) * b(get) : (get) => a(get) / b(get);
    }
    return left;
  }

  private unary(): Node {
    const sign = this.take('+', '-');
    if (!sign) return this.value();
    const inner = this.unary();
    return sign === '-' ? (get) => -inner(get) : inner;
  }

  private value(): Node {
    if (this.take('(')) {
      const inner = this.sum();
      this.expect(')');
      return inner;
    }
    const token = this.tokens[this.pos];
    this.pos += 1;
    if (token?.type === 'number') return () => token.value;
    if (token?.type === 'ref') return (get) => get(token.value);
    if (token?.type === 'name') return this.call(token.value);
    throw new FormulaError();
  }

  private call(name: string): Node {
    const fn = FUNCTIONS.get(name);
    if (!fn) throw new FormulaError();
    this.expect('(');
    const args = [this.sum()];
    while (this.take(',', ';')) args.push(this.sum());
    this.expect(')');
    if (fn.args ? args.length !== fn.args : args.length < 2) throw new FormulaError();
    return (get) => fn.run(args.map((arg) => arg(get)));
  }
}

/** Verweise `@{…}` in einer Formel oder einem Wurf, jeder einmal. */
export const refsIn = (text: string): string[] => [
  ...new Set([...text.matchAll(REF)].map((m) => m[1]!)),
];

/** Verweise ersetzen; `to` bekommt den Inhalt der Klammer und liefert den ganzen neuen Text. */
export const replaceRefs = (text: string, to: (ref: string) => string): string =>
  text.replace(REF, (_, ref: string) => to(ref));

/** Formel lesen; null = nicht lesbar. */
export function parseFormula(source: string): Formula | null {
  if (source.length > FORMULA_MAX) return null;
  const tokens = tokenize(source);
  if (!tokens) return null;
  try {
    const node = new Parser(tokens).parse();
    return {
      refs: refsIn(source),
      run: (get) => {
        const n = floor(node(get));
        // `+ 0` macht aus −0 eine 0.
        return Number.isFinite(n) && Math.abs(n) <= RESULT_MAX ? n + 0 : null;
      },
    };
  } catch (err) {
    if (err instanceof FormulaError) return null;
    throw err;
  }
}

/** Zahl am Ende einer Auswahl wie „Geübt = 2“. */
const OPTION_NUMBER = /=\s*([-+−]?\d+(?:[.,]\d+)?)\s*$/;

/** Bogenwert als Zahl für Formeln und Würfe: Haken 1/0, Auswahl die Zahl nach „=“, sonst 0. */
export function valueNumber(value: unknown): number {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const text = (OPTION_NUMBER.exec(value)?.[1] ?? value).replace('−', '-').replace(',', '.');
  const n = Number(text);
  return Number.isFinite(n) ? n : 0;
}

/** Auswahl ohne ihre Zahl: „Geübt = 2“ → „Geübt“. */
export const optionName = (option: string): string =>
  option.replace(OPTION_NUMBER, '').trim() || option.trim();
