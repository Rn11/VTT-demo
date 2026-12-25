import { useEffect, useRef, useState } from 'react';
import { barMaxKey, fieldNumber, type SheetField } from '@vtt/shared/sheets';
import type { Character } from '@vtt/shared';
import { sheetText, t } from '../i18n';
import './templates/templates.css';

type Value = string | number | boolean;

/** Zahl im Balken: Eingabe gilt beim Verlassen des Feldes. */
function BarNumber({
  id,
  label,
  value,
  editable,
  title,
  onSave,
}: {
  id: string;
  label: string;
  value: Value | undefined;
  editable: boolean;
  title?: string;
  onSave: (v: Value) => void;
}) {
  const stored = String(value ?? '');
  const [local, setLocal] = useState(stored);
  useEffect(() => setLocal(stored), [stored]);
  const commit = () => {
    if (local !== stored) onSave(fieldNumber(local.replace(',', '.')) ?? '');
  };
  return (
    <input
      id={id}
      aria-label={label}
      inputMode="numeric"
      value={local}
      disabled={!editable}
      title={title}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** Balken einer eigenen Vorlage: aktueller Wert, Höchstwert, −/+. */
export function SheetBar({
  field,
  values,
  editable,
  formula,
  onSave,
}: {
  field: SheetField;
  values: Character['values'];
  editable: boolean;
  /** Hinweis zum berechneten Höchstwert. */
  formula: string | undefined;
  onSave: (key: string, v: Value) => void;
}) {
  const label = sheetText(field.label);
  const maxKey = barMaxKey(field.key);
  const now = fieldNumber(values[field.key]);
  // Zuletzt gesendeter Stand: schnelle Klicks zählen auch vor der Antwort des Servers weiter.
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  }, [now]);
  const max = fieldNumber(values[maxKey]);
  const step = (by: number) => {
    const from = latest.current ?? 0;
    const next = max === null ? from + by : Math.min(from + by, Math.max(max, from));
    if (next === from) return;
    latest.current = next;
    onSave(field.key, next);
  };
  const button = (by: number, sign: string) => (
    <button
      type="button"
      className="icon"
      aria-label={`${label} ${sign}1`}
      disabled={by > 0 && max !== null && (now ?? 0) >= max}
      onClick={() => step(by)}
    >
      {sign}
    </button>
  );
  return (
    <div className="field field-bar">
      <label htmlFor={`f-${field.key}`}>{label}</label>
      <div className="sheet-bar" data-testid={`bar-${field.key}`}>
        {editable && button(-1, '−')}
        <BarNumber
          id={`f-${field.key}`}
          label={label}
          value={values[field.key]}
          editable={editable}
          onSave={(v) => {
            latest.current = fieldNumber(v);
            onSave(field.key, v);
          }}
        />
        <span aria-hidden="true">/</span>
        <BarNumber
          id={`f-${maxKey}`}
          label={t('barMax', { name: label })}
          value={values[maxKey]}
          editable={editable && !formula}
          title={formula}
          onSave={(v) => onSave(maxKey, v)}
        />
        {editable && button(1, '+')}
        {max !== null && max > 0 && (
          <progress aria-hidden="true" max={max} value={Math.min(max, Math.max(0, now ?? 0))} />
        )}
      </div>
    </div>
  );
}
