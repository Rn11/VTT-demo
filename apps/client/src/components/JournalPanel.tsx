import { useAllowed } from '../lib/rights';
import { useEffect, useRef, useState } from 'react';
import type { JournalEntry, StatsResponse } from '@vtt/shared';
import { JOURNAL_BODY_MAX } from '@vtt/shared';
import { api } from '../lib/api';
import { recapEntry } from '../lib/recap';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { FormattedText } from './FormattedText';
import { useReveal, scrollToItem } from '../lib/reveal';
import { Quests } from './Quests';
import { Section, confirmDelete } from './ui';

/** Wartezeit bis zum automatischen Speichern beim Tippen. */
const AUTOSAVE_MS = 800;

interface Draft {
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

function EntryEditor({ entry }: { entry: JournalEntry }) {
  const [draft, setDraft] = useState<Draft>({ title: entry.title, body: entry.body });
  const [seen, setSeen] = useState<Draft>({ title: entry.title, body: entry.body });
  const [dirty, setDirty] = useState(CLEAN);
  const latest = useRef({ entry, draft, dirty });
  latest.current = { entry, draft, dirty };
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
    const { entry: e, draft: d, dirty: isDirty } = latest.current;
    if (!isDirty.title && !isDirty.body) return;
    const diff = changes(e, d, isDirty);
    if (diff) send({ type: 'journal.update', id: e.id, ...diff });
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

  const updated = new Date(entry.updatedAt);
  const time = updated.toLocaleString(t('timeLocale'), { dateStyle: 'short', timeStyle: 'short' });

  return (
    <li className="card note" data-testid="journal-entry" data-item-id={entry.id}>
      <div className="grow stack">
        <input
          className="title-input"
          value={draft.title}
          maxLength={120}
          onChange={(e) => edit({ title: e.target.value })}
          onBlur={blurTitle}
          aria-label={`${t('title')}: ${entry.title}`}
        />
        <FormattedField
          rows={6}
          value={draft.body}
          maxLength={JOURNAL_BODY_MAX}
          onChange={(body) => edit({ body })}
          onBlur={flush}
          sharedRefs
          label={`${t('text')}: ${entry.title}`}
        />
        <div className="row">
          <small className="muted grow" aria-live="polite">
            {t('journalEdited', { name: entry.editedBy })}{' '}
            <time dateTime={updated.toISOString()}>{time}</time>
          </small>
          <button
            type="button"
            className="link danger"
            aria-label={`${t('delete')}: ${entry.title}`}
            onClick={() =>
              confirmDelete(entry.title) && send({ type: 'journal.delete', id: entry.id })
            }
          >
            {t('delete')}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Nur lesen (Zuschauer oder Tagebuch von der SL gesperrt). */
function EntryView({ entry }: { entry: JournalEntry }) {
  return (
    <li className="card note" data-testid="journal-entry" data-item-id={entry.id}>
      <div className="grow stack">
        <strong>{entry.title}</strong>
        <FormattedText text={entry.body} />
      </div>
    </li>
  );
}

/** Feste Reihenfolge (Titel, dann id), damit nichts beim Tippen springt. */
const byTitle = (a: JournalEntry, b: JournalEntry) =>
  a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

/** Letzte Sitzung als neuen, frei bearbeitbaren Eintrag anlegen. */
function RecapButton() {
  const adventureId = useGame((s) => s.adventure?.id);
  const [busy, setBusy] = useState(false);
  if (!adventureId) return null;
  const create = async () => {
    setBusy(true);
    const { pushError } = useGame.getState();
    try {
      const entry = recapEntry(
        await api.get<StatsResponse>(`/api/adventures/${adventureId}/stats`),
      );
      // Inzwischen anderes Abenteuer offen: Rückblick gehört nicht dorthin.
      if (useGame.getState().adventure?.id !== adventureId) return;
      if (entry) send({ type: 'journal.create', ...entry });
      else pushError(t('recapEmpty'));
    } catch (e) {
      pushError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="secondary small"
      title={t('recapHint')}
      disabled={busy}
      onClick={() => void create()}
    >
      📜 {t('recapButton')}
    </button>
  );
}

/** Gemeinsames Tagebuch: alle am Tisch schreiben mit (Questlog, Hinweise, Namen). */
export function JournalPanel() {
  const mayWrite = useAllowed('journal');
  useReveal('journal', scrollToItem);
  const entries = Object.values(useGame((s) => s.journal)).sort(byTitle);
  return (
    <div className="panel">
      <Quests />
      <Section
        title={t('tabJournal')}
        actions={
          mayWrite && (
            <button
              type="button"
              onClick={() => send({ type: 'journal.create', title: t('journalNew'), body: '' })}
            >
              + {t('journalNew')}
            </button>
          )
        }
      >
        <p className="muted">{t(mayWrite ? 'journalHint' : 'journalReadOnly')}</p>
        {mayWrite && <RecapButton />}
        {entries.length === 0 && <p className="empty">{t('journalEmpty')}</p>}
        <ul className="cards">
          {entries.map((e) =>
            mayWrite ? <EntryEditor key={e.id} entry={e} /> : <EntryView key={e.id} entry={e} />,
          )}
        </ul>
      </Section>
    </div>
  );
}
