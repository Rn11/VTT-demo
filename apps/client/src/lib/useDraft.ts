import { useEffect, useRef, useState } from 'react';

/** Wartezeit bis zum automatischen Speichern beim Tippen. */
const AUTOSAVE_MS = 800;

export interface Draft {
  title: string;
  body: string;
}

/** Welche Felder hier geändert und noch nicht gespeichert sind. */
type Dirty = Record<keyof Draft, boolean>;
const CLEAN: Dirty = { title: false, body: false };

/** Nur hier geänderte Felder; leerer Titel zählt nicht als Änderung. */
function changes(entry: Draft, draft: Draft, dirty: Dirty): Partial<Draft> | null {
  const title = draft.title.trim();
  const out: Partial<Draft> = {};
  if (dirty.title && title && title !== entry.title) out.title = title;
  if (dirty.body && draft.body !== entry.body) out.body = draft.body;
  return Object.keys(out).length ? out : null;
}

/** Entwurf eines Eintrags mit Titel und Text, der sich beim Tippen selbst speichert. */
export function useDraft(entry: Draft, save: (diff: Partial<Draft>) => void) {
  const [draft, setDraft] = useState<Draft>({ title: entry.title, body: entry.body });
  const [seen, setSeen] = useState<Draft>({ title: entry.title, body: entry.body });
  const [dirty, setDirty] = useState(CLEAN);
  const latest = useRef({ entry, draft, dirty, save });
  latest.current = { entry, draft, dirty, save };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Änderungen anderer übernehmen, aber nie einen ungespeicherten Entwurf überschreiben.
  if (entry.title !== seen.title || entry.body !== seen.body) {
    setSeen({ title: entry.title, body: entry.body });
    setDraft((d) => ({
      title: dirty.title ? d.title : entry.title,
      body: dirty.body ? d.body : entry.body,
    }));
  }

  const flush = () => {
    clearTimeout(timer.current);
    const { entry: e, draft: d, dirty: isDirty, save: store } = latest.current;
    if (!isDirty.title && !isDirty.body) return;
    const diff = changes(e, d, isDirty);
    if (diff) store(diff);
    setDirty(CLEAN);
  };

  // Beim Verlassen (Reiterwechsel, Löschen) nichts verlieren.
  useEffect(() => () => flush(), []);

  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty((d) => ({
      title: d.title || patch.title !== undefined,
      body: d.body || patch.body !== undefined,
    }));
    // Titel erst beim Verlassen: Halb getippte Namen zögen sonst Verweise auf den Eintrag mit.
    if (patch.body === undefined) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  };

  const blurTitle = () => {
    flush();
    if (!draft.title.trim()) setDraft((d) => ({ ...d, title: entry.title }));
  };

  return { draft, edit, flush, blurTitle };
}
