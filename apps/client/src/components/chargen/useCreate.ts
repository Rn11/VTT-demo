import { useEffect, useState } from 'react';
import type { ClientMessage } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';

type BuildMessage = Extract<ClientMessage, { type: 'character.build' | 'character.build2024' }>;

/** So lange bleibt der Knopf nach dem Absenden gesperrt, falls der Server ablehnt. */
const RETRY_MS = 3000;

/**
 * Bogen anlegen und den Assistenten erst schließen, wenn er da ist: Lehnt der Server ab oder bricht
 * jemand das Eintragen echter Würfel ab, bleiben alle Entscheidungen stehen.
 */
export function useCreate(onDone: () => void) {
  const characters = useGame((s) => s.characters);
  const [sent, setSent] = useState<{ name: string; before: ReadonlySet<string> } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const isNew = Object.values(characters).some(
      (c) => sent && c.name === sent.name && !sent.before.has(c.id),
    );
    if (isNew) onDone();
  }, [characters, sent, onDone]);
  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => setBusy(false), RETRY_MS);
    return () => window.clearTimeout(id);
  }, [busy]);
  const create = (msg: BuildMessage) => {
    if (!send(msg)) return;
    setSent({ name: msg.name, before: new Set(Object.keys(characters)) });
    setBusy(true);
  };
  return { create, busy };
}
