import { magicValues, optionName, type Character, type SheetItem } from '@vtt/shared';
import { fieldBonus, fieldKeys, getTemplate, signed, type SheetField } from '@vtt/shared/sheets';
import { diceExpr, t } from '../i18n';

/** Inhalt der Druckansicht eines Bogens: nur Ausgefülltes, Boni schon ausgerechnet. */
export interface PrintField {
  key: string;
  label: string;
  text: string;
  /** Freitext: ganze Zeilenbreite. */
  long: boolean;
}

export interface PrintItem {
  name: string;
  details: string[];
  note: string;
}

function fieldText(field: SheetField, c: Character, values: Character['values']): string {
  const raw = c.values[field.key];
  if (field.type === 'check') return raw ? '✓' : '';
  if (field.type === 'select') return raw === undefined ? '' : optionName(String(raw));
  if (field.type === 'bar') {
    const [now, max] = fieldKeys(field).map((k) => String(c.values[k] ?? '').trim());
    return now || max ? `${now || '–'} / ${max || '–'}` : '';
  }
  const text = raw === undefined ? '' : String(raw).trim();
  // Weder das Feld noch sein Attribut ausgefüllt: „+0“ wäre nur Rauschen.
  if (!text && !String(values[field.key] ?? '') && !(field.base && values[field.base])) return '';
  const bonus = field.mod || field.base ? fieldBonus(field, values[field.key], values) : null;
  if (bonus === null) return text;
  // Attribut mit Modifikator; Fertigkeit/Rettung: fertiger Bonus (leer = aus dem Attribut).
  return field.mod ? `${text} (${signed(bonus)})` : signed(bonus);
}

export function printSections(c: Character): { title: string; fields: PrintField[] }[] {
  const values = magicValues(c);
  return getTemplate(c.templateId)
    .sections.map(({ title, fields }) => ({
      title,
      fields: fields
        .map((f) => ({
          key: f.key,
          label: f.label,
          text: fieldText(f, c, values),
          long: f.type === 'textarea',
        }))
        .filter((f) => f.text !== ''),
    }))
    .filter((s) => s.fields.length > 0);
}

function details(it: SheetItem): string[] {
  return [
    it.kind === 'item' && it.qty !== 1 ? `${it.qty}×` : '',
    it.level ? t('slotLevel', { level: it.level }) : '',
    it.roll ? diceExpr(it.roll) : '',
    it.usesMax !== null ? `${it.uses ?? it.usesMax}/${it.usesMax}` : '',
  ].filter(Boolean);
}

export const printItems = (c: Character, kind: SheetItem['kind']): PrintItem[] =>
  c.items
    .filter((it) => it.kind === kind)
    // Zauber nach Grad; die Reihenfolge innerhalb bleibt.
    .toSorted((a, b) => (a.level ?? 0) - (b.level ?? 0))
    .map((it) => ({ name: it.name, details: details(it), note: it.note.trim() }));
