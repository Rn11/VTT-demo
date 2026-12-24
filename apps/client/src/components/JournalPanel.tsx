import { useAllowed } from '../lib/rights';
import { useState } from 'react';
import type { JournalEntry, StatsResponse } from '@vtt/shared';
import { JOURNAL_BODY_MAX } from '@vtt/shared';
import { api } from '../lib/api';
import { recapEntry } from '../lib/recap';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useDraft } from '../lib/useDraft';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { FormattedText } from './FormattedText';
import { useReveal, scrollToItem } from '../lib/reveal';
import { Lore } from './Lore';
import { Quests } from './Quests';
import { Section, confirmDelete } from './ui';

function EntryEditor({ entry }: { entry: JournalEntry }) {
  const { draft, edit, flush, blurTitle } = useDraft(entry, (diff) =>
    send({ type: 'journal.update', id: entry.id, ...diff }),
  );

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
  const [openLore, setOpenLore] = useState<string | null>(null);
  useReveal('journal', (id) => (useGame.getState().lore[id] ? setOpenLore(id) : scrollToItem(id)));
  const entries = Object.values(useGame((s) => s.journal)).sort(byTitle);
  return (
    <div className="panel">
      <Quests />
      <Lore open={openLore} setOpen={setOpenLore} />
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
