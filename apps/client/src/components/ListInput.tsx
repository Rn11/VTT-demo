import { useEffect, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: readonly (string | number)[];
  onCommit: (v: string[]) => void;
};

const parse = (text: string): string[] => [
  ...new Set(
    text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

/** Liste mit Kommas als Text; gelesen wird beim Verlassen des Felds. */
export function ListInput({ value, onCommit, ...rest }: Props) {
  const shown = value.join(', ');
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <input
      {...rest}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        onCommit(parse(text));
        setText(shown);
      }}
    />
  );
}
