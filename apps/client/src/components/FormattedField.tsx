import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { applyFormat, type FormatKind } from '../lib/formatEdit';
import { t, type TextKey } from '../i18n';
import { FormattedText } from './FormattedText';

const TOOLS: { kind: FormatKind; label: TextKey; sign: ReactNode }[] = [
  { kind: 'bold', label: 'formatBold', sign: <strong>{t('formatBold')[0]}</strong> },
  { kind: 'italic', label: 'formatItalic', sign: <em>{t('formatItalic')[0]}</em> },
  { kind: 'heading', label: 'formatHeading', sign: 'H' },
  { kind: 'list', label: 'formatList', sign: '•' },
  { kind: 'table', label: 'formatTable', sign: '▦' },
  { kind: 'readAloud', label: 'formatReadAloud', sign: '❝' },
];

/**
 * Textfeld mit Formatierung: zeigt den fertigen Text, „Bearbeiten“ öffnet das Feld samt Knöpfen.
 * Ein leerer Text ist gleich zum Schreiben offen.
 */
export function FormattedField({
  value,
  label,
  onChange,
  onBlur,
  rows,
  maxLength,
  placeholder,
  startEditing = false,
}: {
  value: string;
  label: string;
  onChange: (text: string) => void;
  onBlur?: () => void;
  rows: number;
  maxLength?: number;
  placeholder?: string;
  startEditing?: boolean;
}) {
  const [editing, setEditing] = useState(startEditing);
  const area = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  /** Nach dem nächsten Zeichnen: Auswahl setzen bzw. Fokus nach dem Umschalten mitnehmen. */
  const pending = useRef<{ start: number; end: number } | 'edit' | 'read' | null>(null);
  const writing = editing || !value.trim();

  useLayoutEffect(() => {
    const next = pending.current;
    pending.current = null;
    if (!next) return;
    if (next === 'read') editButton.current?.focus();
    else area.current?.focus();
    if (typeof next === 'object') area.current?.setSelectionRange(next.start, next.end);
  });

  const format = (kind: FormatKind) => {
    const el = area.current;
    if (!el) return;
    const edit = applyFormat(
      { text: value, start: el.selectionStart, end: el.selectionEnd },
      kind,
      t('formatColumn'),
    );
    if (maxLength !== undefined && edit.text.length > maxLength) return;
    pending.current = { start: edit.start, end: edit.end };
    setEditing(true);
    onChange(edit.text);
  };

  if (!writing) {
    return (
      <div className="md-field">
        <FormattedText text={value} />
        <button
          ref={editButton}
          type="button"
          className="link"
          aria-label={`${t('edit')}: ${label}`}
          onClick={() => {
            pending.current = 'edit';
            setEditing(true);
          }}
        >
          {t('edit')}
        </button>
      </div>
    );
  }
  return (
    <div className="md-field">
      <div className="md-tools" role="group" aria-label={t('formatTools')}>
        {TOOLS.map(({ kind, label: name, sign }) => (
          <button
            key={kind}
            type="button"
            className="secondary small"
            aria-label={t(name)}
            title={t(name)}
            // Fokus und Auswahl bleiben im Textfeld.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(kind)}
          >
            {sign}
          </button>
        ))}
        {value.trim() && (
          <button
            type="button"
            className="link"
            onClick={() => {
              pending.current = 'read';
              setEditing(false);
            }}
          >
            {t('formatPreview')}
          </button>
        )}
      </div>
      <textarea
        ref={area}
        rows={rows}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={label}
        // Wer schreibt, bleibt im Feld, auch wenn der Text nicht mehr leer ist.
        onFocus={() => setEditing(true)}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </div>
  );
}
