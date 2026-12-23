import {
  TEMPLATE_FIELDS_MAX,
  TEMPLATE_LINKS,
  duplicateKeys,
  isTemplateLink,
  newFieldKey,
  templateDraftSchema,
  validFieldRoll,
  type FieldType,
  type SheetField,
  type SheetTemplate,
  type TemplateDraft,
  type TemplateLink,
} from '@vtt/shared';
import type { TextKey } from '../i18n';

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
});

/** Vorlage bearbeiten; `copy` = als neue Vorlage mit gleichem Aufbau. */
export const editTemplate = (t: SheetTemplate, copy = false): EditTemplate => ({
  name: t.name,
  sections: t.sections.map((s) => ({
    uid: uid(),
    title: s.title,
    fields: s.fields.map((f) => editField(f, copy)),
  })),
});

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

function draftField(f: EditField): TemplateDraft['sections'][number]['fields'][number] {
  const roll = f.type === 'number' ? f.roll.trim() : '';
  return {
    key: f.key,
    label: f.label.trim(),
    type: f.type,
    ...(roll ? { roll } : {}),
    ...(roll && f.scoring === 'mod' ? { mod: true } : {}),
    ...(roll && f.scoring === 'under' ? { under: true } : {}),
    ...(f.origin && f.origin !== f.key ? { from: f.origin } : {}),
  };
}

export const toDraft = (t: EditTemplate): TemplateDraft => ({
  name: t.name.trim(),
  sections: t.sections.map((s) => ({ title: s.title.trim(), fields: s.fields.map(draftField) })),
});

/** Ist der Wurf dieses Feldes unbrauchbar? (Leer = kein Würfelknopf.) */
export function rollProblem(f: EditField): TextKey | null {
  const d = draftField(f);
  if (!d.roll) return null;
  if (!validFieldRoll(d)) return 'templateRollInvalid';
  if (d.mod && !d.roll.includes('@')) return 'templateRollNeedsValue';
  return d.under && d.key === 'init' ? 'templateInitUnder' : null;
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
  for (const f of t.sections.flatMap((s) => s.fields)) {
    const problem = rollProblem(f);
    if (problem) return problem;
  }
  return templateDraftSchema.safeParse(draft).success ? null : 'templateInvalid';
}
