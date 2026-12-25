import { useEffect, useMemo, useState } from 'react';
import type { PlayerNote } from '@vtt/shared';
import { PLAYER_NOTE_BODY_MAX } from '@vtt/shared';
import { useReveal, scrollToItem } from '../lib/reveal';
import { useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useDraft } from '../lib/useDraft';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { FormattedText } from './FormattedText';
import { Section, confirmDelete } from './ui';

/** Feste Reihenfolge (Titel, dann id), damit nichts beim Tippen springt. */
const byTitle = (a: PlayerNote, b: PlayerNote) =>
  a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

function useNotes(): PlayerNote[] {
  const notes = useGame((s) => s.playerNotes);
  return useMemo(() => Object.values(notes).sort(byTitle), [notes]);
}

function NoteEditor({ note }: { note: PlayerNote }) {
  const { draft, edit, flush, blurTitle } = useDraft(note, (diff) =>
    send({ type: 'playerNote.update', id: note.id, ...diff }),
  );
  return (
    <li className="card note" data-testid="player-note" data-item-id={note.id}>
      <div className="grow stack">
        <input
          className="title-input"
          value={draft.title}
          maxLength={120}
          onChange={(e) => edit({ title: e.target.value })}
          onBlur={blurTitle}
          aria-label={`${t('title')}: ${note.title}`}
        />
        <FormattedField
          rows={6}
          value={draft.body}
          maxLength={PLAYER_NOTE_BODY_MAX}
          onChange={(body) => edit({ body })}
          onBlur={flush}
          label={`${t('text')}: ${note.title}`}
        />
        <div className="row">
          <label className="inline grow">
            <input
              type="checkbox"
              checked={note.shared}
              onChange={(e) =>
                send({ type: 'playerNote.update', id: note.id, shared: e.target.checked })
              }
            />{' '}
            {t('playerNoteShare')}
          </label>
          <button
            type="button"
            className="link danger"
            aria-label={`${t('delete')}: ${note.title}`}
            onClick={() =>
              confirmDelete(note.title) && send({ type: 'playerNote.delete', id: note.id })
            }
          >
            {t('delete')}
          </button>
        </div>
      </div>
    </li>
  );
}

function NoteView({ note, author, fresh }: { note: PlayerNote; author?: string; fresh?: boolean }) {
  return (
    <li className="card note" data-testid="player-note" data-item-id={note.id}>
      <div className="grow stack">
        <div>
          <strong>{note.title}</strong> {fresh && <span className="badge">{t('newBadge')}</span>}
        </div>
        {author && <small className="muted">{author}</small>}
        <FormattedText text={note.body} />
      </div>
    </li>
  );
}

/** Reiter „Notizen“ eines Spielers: seine eigenen Einträge. */
export function PlayerNotesPanel() {
  const notes = useNotes();
  const readOnly = useSpectator();
  useReveal('notes', scrollToItem);
  return (
    <div className="panel">
      <Section
        title={t('tabNotes')}
        actions={
          !readOnly && (
            <button
              type="button"
              onClick={() => send({ type: 'playerNote.create', title: t('newNote'), body: '' })}
            >
              + {t('newNote')}
            </button>
          )
        }
      >
        <p className="muted">{t('playerNotesHint')}</p>
        {notes.length === 0 && <p className="empty">{t('playerNotesEmpty')}</p>}
        <ul className="cards">
          {notes.map((n) =>
            readOnly ? <NoteView key={n.id} note={n} /> : <NoteEditor key={n.id} note={n} />,
          )}
        </ul>
      </Section>
    </div>
  );
}

/** Für die Spielleitung: was Spieler mit ihr teilen (nur lesen). Ohne Geteiltes nichts. */
export function SharedPlayerNotes() {
  const notes = useNotes();
  const players = useGame((s) => s.players);
  const unseen = useGame((s) => s.unseenNotes);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set(unseen));
  useEffect(() => {
    if (unseen.length === 0) return;
    // Im Hintergrund hat sie niemand gesehen: Die Meldung des Browsers soll dann stehen bleiben.
    const mark = () => {
      if (document.hidden) return;
      setFresh((old) => new Set([...old, ...unseen]));
      useGame.getState().markNotesSeen();
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [unseen]);
  if (notes.length === 0) return null;
  return (
    <Section title={t('playerNotesShared')}>
      <ul className="cards">
        {notes.map((n) => (
          <NoteView
            key={n.id}
            note={n}
            author={players[n.playerId]?.name ?? ''}
            fresh={fresh.has(n.id)}
          />
        ))}
      </ul>
    </Section>
  );
}
