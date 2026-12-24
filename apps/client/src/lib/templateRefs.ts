import {
  barMaxKey,
  getTemplate,
  optionName,
  refKeys,
  replaceRefs,
  type FieldType,
  type SheetField,
} from '@vtt/shared';
import { t } from '../i18n';

/**
 * Verweise `@{…}` in Formeln und Würfen. Gespeichert sind Schlüssel, die SL liest und schreibt
 * Bezeichnungen. Im Entwurf steht die feste `uid` des Feldes: Umbenennen, Verknüpfen und Verschieben
 * ändern so keine Formel.
 */

interface RefField {
  uid: string;
  key: string;
  label: string;
  type: FieldType;
}

/** Ein Wert, mit dem sich rechnen lässt. */
export interface RefTarget {
  /** Verweis im Entwurf. */
  token: string;
  /** Schlüssel in der Vorlage. */
  key: string;
  /** Bezeichnung, wie sie in der Formel steht. */
  name: string;
}

/** Steht für ein gelöschtes oder unpassendes Feld. */
const MISSING = '?';

const maxName = (label: string): string => t('refMax', { name: label });

export const refTargets = (fields: readonly RefField[]): RefTarget[] =>
  fields.flatMap((f) =>
    refKeys(f).map((key, i) =>
      i === 0
        ? { token: `#${f.uid}`, key, name: f.label }
        : { token: `#${f.uid}#max`, key, name: maxName(f.label) },
    ),
  );

const wrap = (inner: string): string => `@{${inner}}`;
const only = <T>(list: readonly T[]): T | undefined => (list.length === 1 ? list[0] : undefined);

/** Entwurf → Anzeige. */
export const showRefs = (text: string, targets: readonly RefTarget[]): string =>
  replaceRefs(text, (ref) =>
    wrap(ref.startsWith('#') ? targets.find((x) => x.token === ref)?.name || MISSING : ref),
  );

/** Eingabe → Entwurf; nur genau getroffene, eindeutige Bezeichnungen (die Anzeige bleibt gleich). */
export const readRefs = (text: string, targets: readonly RefTarget[]): string =>
  replaceRefs(text, (ref) => wrap(only(targets.filter((x) => x.name === ref))?.token ?? ref));

/** Entwurf → Vorlage; Groß-/Kleinschreibung und Leerzeichen am Rand sind egal. */
export function packRefs(text: string, targets: readonly RefTarget[]): string {
  const plain = (s: string) => s.trim().toLowerCase();
  return replaceRefs(text, (ref) => {
    const found =
      targets.find((x) => x.token === ref) ??
      only(targets.filter((x) => plain(x.name) === plain(ref)));
    return wrap(found?.key ?? ref);
  });
}

/** Vorlage → Entwurf. */
export const unpackRefs = (text: string, stored: ReadonlyMap<string, string>): string =>
  replaceRefs(text, (ref) => wrap(stored.get(ref) ?? ref));

/** Formel eines gespeicherten Feldes mit Bezeichnungen, für den Hinweis im Bogen. */
export function formulaText(templateId: string, formula: string): string {
  const fields = getTemplate(templateId).sections.flatMap((s) => s.fields);
  const nameOf = (key: string): string => {
    const field = fields.find((f) => f.key === key);
    if (field) return field.label;
    const bar = fields.find((f) => f.type === 'bar' && barMaxKey(f.key) === key);
    return bar ? maxName(bar.label) : MISSING;
  };
  return replaceRefs(formula, (key) => wrap(nameOf(key)));
}

/** Einträge einer Auswahl; ein Wert, den die Vorlage nicht mehr kennt, bleibt sichtbar. */
export function selectOptions(
  field: Pick<SheetField, 'options'>,
  value: string,
): { value: string; label: string }[] {
  const list = field.options ?? [];
  return [...list, ...(value && !list.includes(value) ? [value] : [])].map((o) => ({
    value: o,
    label: optionName(o),
  }));
}
