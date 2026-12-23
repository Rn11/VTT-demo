import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { splitRefs } from '@vtt/shared';
import { completeRef, openRef } from '../lib/formatEdit';
import { t } from '../i18n';
import { RefSuggest } from './RefSuggest';
import { TextRefView } from './TextRef';

/** Für das Kürzel „/“ (Chat fokussieren). */
export const CHAT_INPUT_ID = 'chat-input';

/** Länge einer Nachricht (wie im Protokoll). */
const CHAT_MAX = 2000;

/** Nachricht im Protokoll: wörtlich, nur Verweise und Würfel in `[[…]]` sind Knöpfe. */
export function ChatText({ text }: { text: string }) {
  const parts = useMemo(() => splitRefs(text), [text]);
  return parts.map((p, i) => (typeof p === 'string' ? p : <TextRefView key={i} textRef={p} />));
}

/** Chatfeld; nach `[[` erscheinen Ziele, die alle Spieler sehen. */
export function ChatInput({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  /** Schreibmarke (null = Fokus woanders). */
  const [caret, setCaret] = useState<number | null>(null);
  /** Nach dem Einsetzen: Schreibmarke hinter den Verweis. */
  const pending = useRef<number | null>(null);
  const typing = caret === null ? null : openRef(value, caret);

  useLayoutEffect(() => {
    if (pending.current === null) return;
    input.current?.setSelectionRange(pending.current, pending.current);
    pending.current = null;
  });

  return (
    <div
      className="chat-input"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !typing) return;
        e.stopPropagation();
        setCaret(null);
        input.current?.focus();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setCaret(null);
      }}
    >
      {typing && (
        <RefSuggest
          query={typing.query}
          shared
          onPick={(hit) => {
            const edit = completeRef(value, caret!, typing.from, hit.title);
            if (edit.text.length > CHAT_MAX) return;
            pending.current = edit.end;
            input.current?.focus();
            setCaret(edit.end);
            onChange(edit.text);
          }}
        />
      )}
      <input
        ref={input}
        id={CHAT_INPUT_ID}
        aria-label={t('chatLabel')}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          setCaret(e.target.selectionEnd);
          onChange(e.target.value);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionEnd)}
        maxLength={CHAT_MAX}
      />
    </div>
  );
}
