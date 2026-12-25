import { useEffect, useRef, useState } from 'react';
import type { Note } from '@vtt/shared';
import { useFileDrop } from '../lib/fileDrop';
import { downloadBlob, safeFileName } from '../lib/logExport';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { TextRefContext } from './TextRef';
import { FolderField, FolderList } from './Folders';
import { useReveal, scrollToItem } from '../lib/reveal';
import { TEXT_ACCEPT } from '../lib/tableFiles';
import { SharedPlayerNotes } from './PlayerNotes';
import { SessionPlan } from './SessionPlan';
import { Section, confirmDelete } from './ui';

/** Notizen kennt nur die SL: Würfe daraus sind verdeckt. */
const SECRET = { secret: true };

function NoteEditor({ note, onMove }: { note: Note; onMove: (folder: string) => void }) {
  const scenes = Object.values(useGame((s) => s.scenes)).sort((a, b) => a.sort - b.sort);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);

  // Änderungen von außen übernehmen (z. B. aus einem zweiten Fenster).
  useEffect(() => setTitle(note.title), [note.title]);
  useEffect(() => setBody(note.body), [note.body]);

  const saveTitle = () =>
    title.trim() &&
    title !== note.title &&
    send({ type: 'note.update', id: note.id, title: title.trim() });
  const saveBody = () => body !== note.body && send({ type: 'note.update', id: note.id, body });

  return (
    <li className="card note" data-item-id={note.id}>
      <div className="grow stack">
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          aria-label={t('title')}
        />
        <FormattedField
          rows={5}
          value={body}
          onChange={setBody}
          onBlur={saveBody}
          label={t('text')}
        />
        <div className="row">
          <label className="inline">
            {t('noteScene')}{' '}
            <select
              value={note.sceneId ?? ''}
              onChange={(e) =>
                send({ type: 'note.update', id: note.id, sceneId: e.target.value || null })
              }
            >
              <option value="">{t('allScenes')}</option>
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <FolderField kind="note" value={note.folder} onChange={onMove} commitOnBlur />
          <button
            type="button"
            className="link danger"
            onClick={() => confirmDelete(note.title) && send({ type: 'note.delete', id: note.id })}
          >
            {t('delete')}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Texte einlesen und Notizen als Markdown sichern; das Fenster dazu öffnet `FileDrop`. */
function TextFiles({ notes }: { notes: Note[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const [{ notesZip }, { loadNoteImages }] = await Promise.all([
        import('../lib/textFiles'),
        import('../lib/noteImages'),
      ]);
      const { assets } = useGame.getState();
      const images = await loadNoteImages(notes, assets, t('notesImageFolder'));
      const name = safeFileName(useGame.getState().adventure?.name ?? '', t('tabNotes'));
      const zip = new Blob([notesZip(notes, images)], { type: 'application/zip' });
      downloadBlob(`${name} - ${t('tabNotes')}.zip`, zip);
    } catch (e) {
      console.error('saving notes failed', e);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="row wrap">
      <button
        type="button"
        className="link"
        title={t('textsOpenHint')}
        onClick={() => input.current?.click()}
      >
        {t('textsTitle')}
      </button>
      {notes.length > 0 && (
        <button
          type="button"
          className="link"
          title={t('notesSaveHint')}
          disabled={saving}
          onClick={() => void save()}
        >
          {t('notesSave')}
        </button>
      )}
      {failed && (
        <span className="error" role="alert">
          {t('fileDropFailed')}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept={TEXT_ACCEPT}
        multiple
        hidden
        data-testid="text-files"
        onChange={(e) => {
          // Kopie: Beim Leeren des Felds verschwindet die Liste.
          const texts = [...(e.target.files ?? [])];
          e.target.value = '';
          useFileDrop.setState({ texts });
        }}
      />
    </div>
  );
}

export function NotesPanel() {
  const notes = Object.values(useGame((s) => s.notes));
  const viewSceneId = useGame((s) => s.viewSceneId);
  useReveal('notes', scrollToItem);
  const moved = useRef<{ id: string; folder: string } | null>(null);
  const move = (id: string, folder: string) => {
    moved.current = { id, folder };
    send({ type: 'note.update', id, folder });
  };
  // Verschobene Notiz im Zielordner zeigen; wer schon woanders tippt, behält den Fokus.
  useEffect(() => {
    const m = moved.current;
    if (!m || !notes.some((n) => n.id === m.id && n.folder === m.folder)) return;
    moved.current = null;
    if (document.activeElement === document.body) scrollToItem(m.id);
  }, [notes]);
  // Notizen der gerade bearbeiteten Szene zuerst.
  const sorted = [...notes].sort(
    (a, b) =>
      Number(b.sceneId === viewSceneId) - Number(a.sceneId === viewSceneId) ||
      b.updatedAt - a.updatedAt,
  );
  return (
    <div className="panel">
      <SessionPlan />
      <Section
        title={t('tabNotes')}
        actions={
          <button
            type="button"
            onClick={() =>
              send({ type: 'note.create', title: t('newNote'), body: '', sceneId: viewSceneId })
            }
          >
            + {t('newNote')}
          </button>
        }
      >
        <TextFiles notes={notes} />
        {notes.length === 0 && <p className="empty">{t('noNotes')}</p>}
        <TextRefContext value={SECRET}>
          <FolderList kind="note" items={sorted}>
            {(n) => <NoteEditor key={n.id} note={n} onMove={(folder) => move(n.id, folder)} />}
          </FolderList>
        </TextRefContext>
      </Section>
      <SharedPlayerNotes />
    </div>
  );
}
