import {
  TEMPLATE_FIELDS_MAX,
  TEMPLATE_LINKS,
  canCompute,
  duplicateKeys,
  fieldKeys,
  formulaIssues,
  isTemplateLink,
  newFieldKey,
  optionName,
  usesOwnValue,
  templateDraftSchema,
  validFieldRoll,
  type FieldType,
  type FormulaIssue,
  type SheetField,
  type SheetTemplate,
  type TemplateDraft,
  type TemplateLink,
} from '@vtt/shared';
import type { TextKey } from '../i18n';
import { packRefs, refTargets, unpackRefs, type RefTarget } from './templateRefs';

/** Entwurf einer eigenen Bogen-Vorlage im Editor; wird erst beim Speichern geprüft und gepackt. */

/** Was der Wurf bedeutet: frei, mit Attributsmodifikator oder höchstens so hoch wie der Wert. */
export type Scoring = 'plain' | 'mod' | 'under';

export interface EditField {
  /** Fest, solange der Editor offen ist (React-Schlüssel). */
  uid: string;
  key: string;
  /** Schlüssel in der gespeicherten Vorlage; null = neues Feld. */
  origin: string | null;
  label: string;
  type: FieldType;
  roll: string;
  scoring: Scoring;
  /** Leer = von Hand ausfüllen. Verweise wie in templateRefs.ts, ebenso in `roll`. */
  formula: string;
  /** Auswahl: ein Eintrag je Zeile. */
  options: string;
}

export interface EditSection {
  uid: string;
  title: string;
  fields: EditField[];
}

export interface EditTemplate {
  name: string;
  sections: EditSection[];
}

const uid = (): string => newFieldKey(new Set());

export const newField = (
  label = '',
  type: FieldType = 'number',
  link?: TemplateLink,
): EditField => ({
  uid: uid(),
  key: link ?? uid(),
  origin: null,
  label,
  type,
  roll: '',
  scoring: 'plain',
  formula: '',
  options: '',
});

export const newSection = (title = '', fields: EditField[] = [newField()]): EditSection => ({
  uid: uid(),
  title,
  fields,
});

const editField = (f: SheetField, copy: boolean): EditField => ({
  uid: uid(),
  key: copy && !isTemplateLink(f.key) ? uid() : f.key,
  origin: copy ? null : f.key,
  label: f.label,
  type: f.type,
  roll: f.roll ?? '',
  scoring: f.mod ? 'mod' : f.under ? 'under' : 'plain',
  formula: f.formula ?? '',
  options: (f.options ?? []).join('\n'),
});

/** Vorlage bearbeiten; `copy` = als neue Vorlage mit gleichem Aufbau. */
export function editTemplate(t: SheetTemplate, copy = false): EditTemplate {
  const pairs = t.sections.flatMap((s) => s.fields.map((f) => [f, editField(f, copy)] as const));
  const edited = new Map(pairs);
  // Schlüssel der Vorlage → fester Verweis im Entwurf.
  const stored = new Map(
    pairs.flatMap(([f, e]) => {
      const targets = refTargets([e]);
      return fieldKeys(f).flatMap((key, i) => (targets[i] ? [[key, targets[i].token]] : []));
    }) as [string, string][],
  );
  return {
    name: t.name,
    sections: t.sections.map((s) => ({
      uid: uid(),
      title: s.title,
      fields: s.fields.map((f) => {
        const e = edited.get(f)!;
        return {
          ...e,
          roll: unpackRefs(e.roll, stored),
          formula: unpackRefs(e.formula, stored),
        };
      }),
    })),
  };
}

/** Verknüpfungen, die zur Feldart passen. */
export const linksFor = (type: FieldType): TemplateLink[] =>
  (Object.keys(TEMPLATE_LINKS) as TemplateLink[]).filter((k) =>
    (TEMPLATE_LINKS[k] as readonly FieldType[]).includes(type),
  );

/** Verknüpfung setzen oder lösen (`null`). */
export function withLink(f: EditField, link: TemplateLink | null): EditField {
  if (link) return { ...f, key: link };
  if (!isTemplateLink(f.key)) return f;
  return { ...f, key: f.origin && !isTemplateLink(f.origin) ? f.origin : uid() };
}

/** Feldart wechseln; eine unpassende Verknüpfung löst sich. */
export function withType(f: EditField, type: FieldType): EditField {
  const next = { ...f, type };
  return isTemplateLink(f.key) && !linksFor(type).includes(f.key) ? withLink(next, null) : next;
}

/** Eintrag um `by` Plätze verschieben; am Rand unverändert. */
export function moved<T>(list: readonly T[], index: number, by: number): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return [...list];
  const rest = list.filter((_, i) => i !== index);
  return [...rest.slice(0, target), list[index]!, ...rest.slice(target)];
}

type DraftField = TemplateDraft['sections'][number]['fields'][number];

const optionList = (options: string): string[] =>
  options
    .split('\n')
    .map((o) => o.trim())
    .filter(Boolean);

function draftField(f: EditField, targets: readonly RefTarget[]): DraftField {
  const roll = f.type === 'number' ? packRefs(f.roll.trim(), targets) : '';
  const formula = canCompute(f) ? packRefs(f.formula.trim(), targets) : '';
  return {
    key: f.key,
    label: f.label.trim(),
    type: f.type,
    ...(roll ? { roll } : {}),
    ...(roll && f.scoring === 'mod' ? { mod: true } : {}),
    ...(roll && f.scoring === 'under' ? { under: true } : {}),
    ...(formula ? { formula } : {}),
    ...(f.type === 'select' ? { options: optionList(f.options) } : {}),
    ...(f.origin && f.origin !== f.key ? { from: f.origin } : {}),
  };
}

/** Alle Werte des Entwurfs, mit denen sich rechnen lässt. */
export const targetsOf = (t: EditTemplate): RefTarget[] =>
  refTargets(t.sections.flatMap((s) => s.fields));

export function toDraft(t: EditTemplate): TemplateDraft {
  const targets = targetsOf(t);
  return {
    name: t.name.trim(),
    sections: t.sections.map((s) => ({
      title: s.title.trim(),
      fields: s.fields.map((f) => draftField(f, targets)),
    })),
  };
}

/** Ist der Wurf dieses Feldes unbrauchbar? (Leer = kein Würfelknopf.) */
function rollProblem(d: DraftField): TextKey | null {
  if (!d.roll) return null;
  if (!validFieldRoll(d)) return 'templateRollInvalid';
  if (d.mod && !usesOwnValue(d.roll)) return 'templateRollNeedsValue';
  return d.under && d.key === 'init' ? 'templateInitUnder' : null;
}

function optionsProblem({ options }: DraftField): TextKey | null {
  if (!options) return null;
  if (options.length === 0) return 'templateNoOptions';
  return new Set(options.map(optionName)).size < options.length ? 'templateOptionTwice' : null;
}

const ISSUE_TEXT: Record<FormulaIssue, TextKey> = {
  syntax: 'formulaInvalid',
  unknown: 'formulaUnknown',
  cycle: 'formulaCycle',
};

export interface FieldProblem {
  /** Eingabe, die nicht stimmt. */
  at: 'roll' | 'formula' | 'options';
  text: TextKey;
}

/** Unbrauchbare Würfe, Formeln und Auswahlen, je Feld (Schlüssel). */
export function fieldProblems(draft: TemplateDraft): Map<string, FieldProblem> {
  const fields = draft.sections.flatMap((s) => s.fields);
  const issues = formulaIssues(fields);
  // Ohne Wurf gerechnet: Der Fehler steckt dann sicher in der Formel.
  const inFormula = formulaIssues(fields.map(({ roll: _roll, ...f }) => f));
  const problemOf = (f: DraftField): FieldProblem | null => {
    const formula = inFormula.get(f.key);
    if (formula) return { at: 'formula', text: ISSUE_TEXT[formula] };
    const issue = issues.get(f.key);
    const roll = issue ? ISSUE_TEXT[issue] : rollProblem(f);
    if (roll) return { at: 'roll', text: roll };
    const options = optionsProblem(f);
    return options && { at: 'options', text: options };
  };
  return new Map(
    fields.flatMap((f) => {
      const problem = problemOf(f);
      return problem ? [[f.key, problem] as const] : [];
    }),
  );
}

/** Erster Grund, warum der Entwurf nicht gespeichert werden kann. */
export function templateProblem(t: EditTemplate): TextKey | null {
  const draft = toDraft(t);
  const fields = draft.sections.flatMap((s) => s.fields);
  if (!draft.name) return 'templateNoName';
  if (fields.length === 0) return 'templateNoFields';
  if (fields.length > TEMPLATE_FIELDS_MAX) return 'templateTooManyFields';
  if (draft.sections.some((s) => !s.title)) return 'templateNoTitle';
  if (fields.some((f) => !f.label)) return 'templateNoLabel';
  if (duplicateKeys(draft).length > 0) return 'templateLinkTwice';
  const [problem] = fieldProblems(draft).values();
  if (problem) return problem.text;
  return templateDraftSchema.safeParse(draft).success ? null : 'templateInvalid';
}
