import { parseFormula, refsIn, valueNumber, type Formula } from './formula';
import { barMaxKey, fieldKeys, getTemplate, type SheetField, type SheetTemplate } from './sheets';

/**
 * Berechnete Felder eigener Vorlagen. Gerechnet wird beim Lesen des Bogens (Server, `toCharacter`):
 * Figur, Kampf, Würfe und Client sehen dadurch immer den fertigen Wert.
 */

type Field = Pick<SheetField, 'key' | 'type' | 'formula' | 'roll'>;
type Values = Record<string, string | number | boolean>;

/** Bogenwert, den die Formel füllt; beim Balken der Höchstwert. */
export const computedKey = (f: Pick<SheetField, 'key' | 'type'>): string =>
  f.type === 'bar' ? barMaxKey(f.key) : f.key;

/** Werte eines Felds, mit denen sich rechnen lässt (Text nicht). */
export const refKeys = (f: Pick<SheetField, 'key' | 'type'>): string[] =>
  f.type === 'text' || f.type === 'textarea' ? [] : fieldKeys(f);

/** `syntax`: nicht lesbar, `unknown`: Feld gibt es nicht, `cycle`: hängt von sich selbst ab. */
export type FormulaIssue = 'syntax' | 'unknown' | 'cycle';

/** Welche berechneten Werte braucht `key`, direkt oder über andere Formeln? */
function dependencies(key: string, refsOf: ReadonlyMap<string, readonly string[]>): Set<string> {
  const seen = new Set<string>();
  const open = [...(refsOf.get(key) ?? [])];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    open.push(...(refsOf.get(next) ?? []));
  }
  return seen;
}

/** Fehler in Formeln und Verweisen eines Aufbaus, je Feldschlüssel. */
export function formulaIssues(fields: readonly Field[]): Map<string, FormulaIssue> {
  const known = new Set(fields.flatMap(refKeys));
  const refsOf = new Map(
    fields.flatMap((f) => (f.formula ? [[computedKey(f), refsIn(f.formula)] as const] : [])),
  );
  const issueOf = (f: Field): FormulaIssue | null => {
    if (f.formula !== undefined && !parseFormula(f.formula)) return 'syntax';
    const refs = [...refsIn(f.formula ?? ''), ...refsIn(f.roll ?? '')];
    if (refs.some((r) => !known.has(r))) return 'unknown';
    const own = computedKey(f);
    return f.formula && dependencies(own, refsOf).has(own) ? 'cycle' : null;
  };
  return new Map(
    fields.flatMap((f) => {
      const issue = issueOf(f);
      return issue ? [[f.key, issue] as const] : [];
    }),
  );
}

type Step = readonly [key: string, formula: Formula];
/** Gelesene Formeln je Vorlage, in Rechenreihenfolge. */
const compiled = new WeakMap<SheetTemplate, readonly Step[]>();

function compile(template: SheetTemplate): readonly Step[] {
  const formulas = new Map(
    template.sections
      .flatMap((s) => s.fields)
      .flatMap((f) => {
        const formula = f.formula === undefined ? null : parseFormula(f.formula);
        return formula ? [[computedKey(f), formula] as const] : [];
      }),
  );
  const steps = new Map<string, Formula>();
  const visiting = new Set<string>();
  const visit = (key: string) => {
    const formula = formulas.get(key);
    // Kreise lehnt das Schema ab; hier nur nicht endlos laufen.
    if (!formula || steps.has(key) || visiting.has(key)) return;
    visiting.add(key);
    formula.refs.forEach(visit);
    steps.set(key, formula);
  };
  [...formulas.keys()].forEach(visit);
  return [...steps];
}

/** Bogenwerte samt berechneter Felder; nicht Berechenbares bleibt leer. */
export function withComputed(templateId: string, values: Values): Values {
  const template = getTemplate(templateId);
  let steps = compiled.get(template);
  if (!steps) {
    steps = compile(template);
    compiled.set(template, steps);
  }
  if (steps.length === 0) return values;
  const out: Values = { ...values };
  for (const [key, formula] of steps) out[key] = formula.run((ref) => valueNumber(out[ref])) ?? '';
  return out;
}
