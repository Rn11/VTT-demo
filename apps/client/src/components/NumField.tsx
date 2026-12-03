import { useEffect, useState, type InputHTMLAttributes } from 'react';

type NumFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number | null;
  onCommit: (v: number | null) => void;
  min: number;
  max: number;
  /** Dezimalzahlen erlauben (z. B. 4,5 m). */
  decimal?: boolean;
  /** Leeres Feld = null statt alter Wert. */
  nullable?: boolean;
};

/** Zahlenfeld mit lokalem Text: Zwischenstände wie „-“ oder „4,“ bleiben stehen, gespeichert wird beim Verlassen. */
export function NumField({ value, onCommit, min, max, decimal, nullable, ...rest }: NumFieldProps) {
  const shown = value === null ? '' : String(value).replace('.', decimal ? ',' : '.');
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const v = text.trim();
    if (v === '' && nullable) return onCommit(null);
    const n = Number(v.replace(',', '.').replace(/^\+/, ''));
    if (v === '' || !Number.isFinite(n)) return setText(shown);
    const clamped = Math.min(max, Math.max(min, decimal ? n : Math.trunc(n)));
    onCommit(clamped);
    setText(String(clamped).replace('.', decimal ? ',' : '.'));
  };
  return (
    <input
      {...rest}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
    />
  );
}
