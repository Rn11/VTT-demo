import { z } from 'zod';
import { computedKey, formulaIssues } from './computed';
import { parseDice } from './dice';
import { FORMULA_MAX, optionName, parseFormula, refsIn } from './formula';
import {
  fieldKeys,
  fieldRollExpression,
  usesOwnValue,
  type FieldType,
  type SheetField,
  type SheetTemplate,
} from './sheets';

/**
 * Eigene Bogen-Vorlagen der Spielleitung (`adventures.sheet_templates`). Verknüpfte Felder tragen
 * den Schlüssel der mitgelieferten Bögen (`hp`, `ac`, `init` …): Figur, Kampf und Gruppenübersicht
 * lesen sie dadurch ohne Sonderfall. Alle anderen Schlüssel beginnen mit `x_` und können so keine
 * Regelautomatik auslösen.
 */

export const SHEET_TEMPLATES_MAX = 20;
export const TEMPLATE_SECTIONS_MAX = 20;
export const TEMPLATE_FIELDS_MAX = 100;
export const TEMPLATE_LABEL_MAX = 60;
export const TEMPLATE_ROLL_MAX = 200;
export const TEMPLATE_OPTIONS_MAX = 40;

/** Felder, die mit Figur und Kampf verknüpft sind, und die Feldarten dafür. */
export const TEMPLATE_LINKS = {
  hp: ['number', 'bar'],
  hpMax: ['number'],
  hpTemp: ['number'],
  ac: ['number'],
  init: ['number'],
} as const satisfies Record<string, readonly FieldType[]>;
export type TemplateLink = keyof typeof TEMPLATE_LINKS;

export const isTemplateLink = (key: string): key is TemplateLink =>
  Object.hasOwn(TEMPLATE_LINKS, key);

export const TEMPLATE_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'bar',
  'check',
  'select',
] as const satisfies readonly FieldType[];

const OWN_KEY = /^x_[a-z0-9]{4,16}$/;
const fieldKey = z.string().refine((k) => isTemplateLink(k) || OWN_KEY.test(k));
const label = z.string().trim().min(1).max(TEMPLATE_LABEL_MAX);

/** Neuer Schlüssel für ein eigenes Feld. */
export function newFieldKey(taken: ReadonlySet<string>): string {
  for (;;) {
    const key = `x_${Math.floor(Math.random() * 36 ** 8)
      .toString(36)
      .padStart(8, '0')}`;
    if (!taken.has(key)) return key;
  }
}

/** Beispielwerte, mit denen ein Wurf lesbar sein muss; Initiative würfelt der Kampf ungefragt. */
const ROLL_SAMPLES = [1];
const INIT_SAMPLES = [-5, 0, 1, 20];

/**
 * Wurf eines Feldes: gültiger Würfelausdruck, höchstens ein `@` für den Feldwert. Ob es Felder aus
 * Verweisen `@{…}` gibt, prüft der ganze Aufbau (`formulaIssues`).
 */
export function validFieldRoll(field: Pick<SheetField, 'key' | 'type' | 'roll'>): boolean {
  const { roll } = field;
  if (!roll || roll.split(/@(?!\{)/).length > 2) return false;
  const samples = field.key === 'init' ? INIT_SAMPLES : ROLL_SAMPLES;
  try {
    for (const n of samples) {
      const others = Object.fromEntries(refsIn(roll).map((key) => [key, n]));
      parseDice(fieldRollExpression({ ...field, label: '', roll }, n, others) ?? '');
    }
    return true;
  } catch {
    return false;
  }
}

/** LP und temporäre LP ändern sich im Spiel: Eine Formel überschriebe jeden Treffer. */
const NEVER_COMPUTED: readonly string[] = ['hp', 'hpTemp'];

/** Kann dieses Feld (beim Balken: sein Höchstwert) berechnet werden? */
export const canCompute = (f: Pick<SheetField, 'key' | 'type'>): boolean =>
  (f.type === 'number' || f.type === 'bar') && !NEVER_COMPUTED.includes(computedKey(f));

/** Passen Art, Verknüpfung und Wurf eines Feldes zusammen? */
export function validTemplateField(f: Omit<SheetField, 'label'>): boolean {
  if (isTemplateLink(f.key) && !(TEMPLATE_LINKS[f.key] as readonly FieldType[]).includes(f.type))
    return false;
  if ((f.type === 'select') !== (f.options !== undefined)) return false;
  if (f.formula !== undefined && !(canCompute(f) && parseFormula(f.formula))) return false;
  if (f.roll === undefined) return !f.mod && !f.under;
  if (f.type !== 'number' || !validFieldRoll(f)) return false;
  if (f.mod && (f.under || !usesOwnValue(f.roll))) return false;
  // Initiative zählt höher = früher: ein Zielwert ergäbe keinen Sinn.
  return !(f.under && f.key === 'init');
}

const fieldShape = z.object({
  key: fieldKey,
  label,
  type: z.enum(TEMPLATE_FIELD_TYPES),
  roll: z.string().trim().min(1).max(TEMPLATE_ROLL_MAX).optional(),
  mod: z.boolean().optional(),
  under: z.boolean().optional(),
  formula: z.string().trim().min(1).max(FORMULA_MAX).optional(),
  options: z
    .array(label)
    .min(1)
    .max(TEMPLATE_OPTIONS_MAX)
    .refine((list) => new Set(list.map(optionName)).size === list.length)
    .optional(),
});

interface FieldsOf {
  sections: readonly { fields: readonly Omit<SheetField, 'label'>[] }[];
}

const allFields = <F>(sections: readonly { fields: readonly F[] }[]): F[] =>
  sections.flatMap((s) => [...s.fields]);

/** Doppelt belegte Bogenwerte (auch der Höchstwert eines Balkens zählt). */
export function duplicateKeys({ sections }: FieldsOf): string[] {
  const keys = allFields(sections).flatMap(fieldKeys);
  return [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
}

function validLayout(t: FieldsOf): boolean {
  const n = allFields(t.sections).length;
  return (
    n >= 1 &&
    n <= TEMPLATE_FIELDS_MAX &&
    duplicateKeys(t).length === 0 &&
    formulaIssues(allFields(t.sections)).size === 0
  );
}

const layoutOf = <F extends z.ZodType>(field: F) => ({
  name: label,
  sections: z
    .array(z.object({ title: label, fields: z.array(field).max(TEMPLATE_FIELDS_MAX) }))
    .min(1)
    .max(TEMPLATE_SECTIONS_MAX),
});

const templateField = fieldShape.refine(validTemplateField);
const id = z.string().min(1).max(40);

/** Aufbau ohne ID, z. B. in einer Charakterdatei. */
export const templateLayoutSchema = z.object(layoutOf(templateField)).refine(validLayout);
export type TemplateLayout = z.infer<typeof templateLayoutSchema>;

export const sheetTemplateSchema = z.object({ id, ...layoutOf(templateField) }).refine(validLayout);

/** Beim Speichern: `from` = bisheriger Schlüssel, wenn sich die Verknüpfung geändert hat. */
const draftField = fieldShape.extend({ from: fieldKey.optional() }).refine(validTemplateField);
export const templateDraftSchema = z.object(layoutOf(draftField)).refine(validLayout);
export type TemplateDraft = z.infer<typeof templateDraftSchema>;

export const sheetTemplateMessages = [
  /** `id: null` = neu anlegen. */
  z.object({
    type: z.literal('sheetTemplate.save'),
    id: id.nullable(),
    draft: templateDraftSchema,
  }),
  z.object({ type: z.literal('sheetTemplate.delete'), id }),
] as const;

/** Entwurf ohne `from`, wie er gespeichert wird. */
export const layoutOfDraft = ({ name, sections }: TemplateDraft): TemplateLayout => ({
  name,
  sections: sections.map((s) => ({
    title: s.title,
    fields: s.fields.map(({ from: _from, ...f }) => f),
  })),
});

/** Gespeicherte Liste lesen; Unbrauchbares fällt weg. */
export function normalizeTemplates(raw: unknown): SheetTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x) => sheetTemplateSchema.safeParse(x).data ?? [])
    .slice(0, SHEET_TEMPLATES_MAX);
}

type Values = Record<string, string | number | boolean>;

/** Woher ein Bogenwert nach der Änderung kommt. */
interface ValueMove {
  to: string;
  from: string;
  type: FieldType;
  options?: readonly string[];
}

/** Bogenwerte, die der Entwurf übernimmt (Balken: auch der Höchstwert). */
function valueMoves(draft: TemplateDraft): ValueMove[] {
  const fields = allFields(draft.sections);
  const keysFrom = (f: (typeof fields)[number], key: string) => fieldKeys({ ...f, key });
  const moved = new Set(fields.flatMap((f) => (f.from ? keysFrom(f, f.from) : [])));
  return fields.flatMap((f) => {
    const from = keysFrom(f, f.from ?? f.key);
    return (
      fieldKeys(f)
        .map((to, i) => ({ to, from: from[i]!, type: f.type, options: f.options }))
        // Neues Feld auf einem Schlüssel, dessen Wert gerade umzieht: startet leer.
        .filter((m) => f.from || !moved.has(m.from))
    );
  });
}

/** Gewählter Eintrag mit geänderter Zahl („Geübt = 2“ → „Geübt = 3“) bleibt gewählt. */
const sameOption = (value: Values[string], options: readonly string[] | undefined) =>
  typeof value === 'string'
    ? (options?.find((o) => optionName(o) === optionName(value)) ?? value)
    : value;

/**
 * Bogenwerte nach einer Änderung der Vorlage: Felder mit neuer Verknüpfung nehmen ihren Wert mit,
 * Werte gelöschter Felder fallen weg. Was nie zur Vorlage gehörte, bleibt unberührt.
 */
export function migrateValues(before: SheetTemplate, draft: TemplateDraft, values: Values): Values {
  const known = new Set(allFields(before.sections).flatMap(fieldKeys));
  const next: Values = Object.fromEntries(Object.entries(values).filter(([k]) => !known.has(k)));
  for (const { to, from, type, options } of valueMoves(draft)) {
    const value = known.has(from) ? values[from] : undefined;
    // Haken gegen Text/Zahl: passt nicht, Feld startet leer.
    if (value !== undefined && (type === 'check') === (typeof value === 'boolean'))
      next[to] = sameOption(value, options);
  }
  return next;
}

/** Bestehende Felder, deren Werte (ganz oder beim Balken das Maximum) der Entwurf verliert. */
export function lostFields(before: SheetTemplate, draft: TemplateDraft): SheetField[] {
  const kept = new Map(valueMoves(draft).map((m) => [m.from, m.type]));
  return allFields(before.sections).filter((f) =>
    fieldKeys(f).some((k) => {
      const type = kept.get(k);
      return type === undefined || (type === 'check') !== (f.type === 'check');
    }),
  );
}
