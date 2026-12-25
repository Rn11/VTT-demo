import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { imageText } from '@vtt/shared';
import {
  applyFormat,
  completeRef,
  insertImage,
  openRef,
  type FormatKind,
  type TextEdit,
} from '../lib/formatEdit';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { FormattedText } from './FormattedText';
import { Icon } from './Icon';
import { RefSuggest } from './RefSuggest';
import { TextImageDialog } from './TextImage';

const TOOLS: { kind: FormatKind; label: TextKey; sign: ReactNode }[] = [
  { kind: 'bold', label: 'formatBold', sign: <strong>{t('formatBold')[0]}</strong> },
  { kind: 'italic', label: 'formatItalic', sign: <em>{t('formatItalic')[0]}</em> },
  { kind: 'heading', label: 'formatHeading', sign: 'H' },
  { kind: 'list', label: 'formatList', sign: '•' },
  { kind: 'table', label: 'formatTable', sign: '▦' },
  { kind: 'readAloud', label: 'formatReadAloud', sign: '❝' },
  { kind: 'ref', label: 'formatRef', sign: '[[ ]]' },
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
  sharedRefs = false,
}: {
  value: string;
  label: string;
  onChange: (text: string) => void;
  onBlur?: () => void;
  rows: number;
  maxLength?: number;
  placeholder?: string;
  startEditing?: boolean;
  /** Verweise nur auf das vorschlagen, was auch die Spieler sehen. */
  sharedRefs?: boolean;
}) {
  const [editing, setEditing] = useState(startEditing);
  const area = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  /** Nach dem nächsten Zeichnen: Auswahl setzen bzw. Fokus nach dem Umschalten mitnehmen. */
  const pending = useRef<{ start: number; end: number } | 'edit' | 'read' | null>(null);
  const writing = editing || !value.trim();
  /** Schreibmarke im Textfeld (null = Fokus woanders), für Vorschläge zu `[[…`. */
  const [caret, setCaret] = useState<number | null>(null);
  /** Nur die SL hat eine Bibliothek. */
  const isGm = useGame((s) => s.me?.role === 'gm');
  /** Auswahl beim Öffnen der Bildauswahl (null = zu). */
  const [placing, setPlacing] = useState<{ start: number; end: number } | null>(null);
  const typing = caret === null ? null : openRef(value, caret);

  useLayoutEffect(() => {
    const next = pending.current;
    pending.current = null;
    if (!next) return;
    if (next === 'read') editButton.current?.focus();
    else area.current?.focus();
    if (typeof next === 'object') area.current?.setSelectionRange(next.start, next.end);
  });

  /** false = zu lang, nichts geändert. */
  const put = (edit: TextEdit): boolean => {
    if (maxLength !== undefined && edit.text.length > maxLength) return false;
    pending.current = { start: edit.start, end: edit.end };
    setEditing(true);
    setCaret(edit.end);
    onChange(edit.text);
    return true;
  };

  const format = (kind: FormatKind) => {
    const el = area.current;
    if (!el) return;
    const edit = applyFormat(
      { text: value, start: el.selectionStart, end: el.selectionEnd },
      kind,
      t('formatColumn'),
    );
    put(edit);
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
    <div
      className="md-field"
      onKeyDown={(e) => {
        // Esc schließt nur die Vorschläge, nicht das Fenster mit dem Entwurf darunter.
        if (e.key !== 'Escape' || !typing) return;
        e.stopPropagation();
        setCaret(null);
        area.current?.focus();
      }}
      onBlur={(e) => {
        // Vorschläge bleiben, solange der Fokus im Feld samt Knöpfen liegt.
        if (!e.currentTarget.contains(e.relatedTarget)) setCaret(null);
      }}
    >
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
        {isGm && (
          <button
            type="button"
            className="secondary small"
            aria-label={t('textImageInsert')}
            title={t('textImageInsert')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const el = area.current;
              if (el) setPlacing({ start: el.selectionStart, end: el.selectionEnd });
            }}
          >
            <Icon name="image" size={14} />
          </button>
        )}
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
        onChange={(e) => {
          setCaret(e.target.selectionEnd);
          onChange(e.target.value);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionEnd)}
        onBlur={onBlur}
      />
      {placing && (
        <TextImageDialog
          onClose={() => setPlacing(null)}
          onInsert={(id, alt) => {
            const fits = put(insertImage({ text: value, ...placing }, imageText(id, alt)));
            if (fits) setPlacing(null);
            return fits;
          }}
        />
      )}
      {typing && (
        <RefSuggest
          query={typing.query}
          shared={sharedRefs}
          onPick={(hit) => put(completeRef(value, caret!, typing.from, hit.title))}
        />
      )}
    </div>
  );
}
