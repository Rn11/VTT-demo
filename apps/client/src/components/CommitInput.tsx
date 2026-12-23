import { useEffect, useState, type InputHTMLAttributes } from 'react';

/** Leeres Feld → null, sonst ganze Zahl im Bereich. */
export function parseCount(raw: string, max: number): number | null {
  if (raw.trim() === '') return null;
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : null;
}

type CommitInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onCommit: (v: string) => void;
};

/** Eingabefeld mit lokalem Zustand: speichert beim Verlassen/Enter, übernimmt fremde Änderungen. */
export function CommitInput({ value, onCommit, ...rest }: CommitInputProps) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <input
      {...rest}
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => local !== value && onCommit(local)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
