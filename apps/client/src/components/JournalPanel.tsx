import { useEffect, useState } from 'react';
import type { JournalEntry } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Section, confirmDelete } from './ui';

function EntryEditor({ entry }: { entry: JournalEntry }) {
  const [title, setTitle] = useState(entry.title);
  const [body, setBody] = useState(entry.body);

  // Änderungen anderer übernehmen.
  useEffect(() => setTitle(entry.title), [entry.title]);
  useEffect(() => setBody(entry.body), [entry.body]);

  const saveTitle = () =>
    title.trim() &&
    title !== entry.title &&
    send({ type: 'journal.update', id: entry.id, title: title.trim() });
  const saveBody = () =>
    body !== entry.body && send({ type: 'journal.update', id: entry.id, body });
  const time = new Date(entry.updatedAt).toLocaleString(t('timeLocale'), {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  return (
    <li className="card note" data-testid="journal-entry">
      <div className="grow stack">
        <input
          className="title-input"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          aria-label={t('title')}
        />
        <textarea
          rows={6}
          value={body}
          maxLength={20_000}
          onChange={(e) => setBody(e.target.value)}
          onBlur={saveBody}
          aria-label={`${t('text')}: ${entry.title}`}
        />
        <div className="row">
          <small className="muted grow">{t('journalEdited', { name: entry.editedBy, time })}</small>
          <button
            type="button"
            className="link danger"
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

/** Gemeinsames Tagebuch: alle am Tisch schreiben mit (Questlog, Hinweise, Namen). */
export function JournalPanel() {
  const entries = Object.values(useGame((s) => s.journal)).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  return (
    <div className="panel">
      <Section
        title={t('tabJournal')}
        actions={
          <button
            type="button"
            onClick={() => send({ type: 'journal.create', title: t('journalNew'), body: '' })}
          >
            + {t('journalNew')}
          </button>
        }
      >
        <p className="muted">{t('journalHint')}</p>
        {entries.length === 0 && <p className="empty">{t('journalEmpty')}</p>}
        <ul className="cards">
          {entries.map((e) => (
            <EntryEditor key={e.id} entry={e} />
          ))}
        </ul>
      </Section>
    </div>
  );
}
