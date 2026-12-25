import { useEffect, useMemo, useRef, useState } from 'react';
import { TEXT_IMPORT_MAX, TEXT_TARGETS, type TextEntry } from '@vtt/shared';
import { importTexts, uploadAsset } from '../lib/api';
import { useGame } from '../lib/store';
import {
  buildEntries,
  folderOf,
  guessTarget,
  importLimit,
  prepareTexts,
  type TextChoice,
} from '../lib/textImport';
import { readTextFiles, type TextFile, type TextProblem, type TextRead } from '../lib/textFiles';
import { ZIP_IMAGES_MAX, uploadImages, usedImages, withImageIds } from '../lib/zipImages';
import { t, type TextKey } from '../i18n';
import { Modal } from './ui';

const CHOICES: Record<TextChoice, TextKey> = {
  note: 'textsAsNote',
  handout: 'textsAsHandout',
  person: 'lorePerson',
  place: 'lorePlace',
  skip: 'textsSkip',
};
const PROBLEMS: Record<TextProblem, TextKey> = {
  zipTooBig: 'textsZipTooBig',
  zipBroken: 'textsZipBroken',
  textTooBig: 'textsFileTooBig',
  textBinary: 'textsBinary',
  tooMuch: 'textsTooMuch',
};
/** Mehr Hinweise zu einzelnen Dateien helfen nicht weiter. */
const PROBLEMS_SHOWN = 8;

const shortList = (names: readonly string[]): string =>
  names.length > PROBLEMS_SHOWN
    ? `${names.slice(0, PROBLEMS_SHOWN).join(', ')} …`
    : names.join(', ');

function ChoiceSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  /** null = im Ordner gemischt. */
  value: TextChoice | null;
  onChange: (choice: TextChoice) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value as TextChoice)}
    >
      {value === null && (
        <option value="" disabled>
          {t('textsMixed')}
        </option>
      )}
      {[...TEXT_TARGETS, 'skip' as const].map((c) => (
        <option key={c} value={c}>
          {t(CHOICES[c])}
        </option>
      ))}
    </select>
  );
}

function FolderChoice({
  files,
  choiceOf,
  onChoose,
}: {
  files: TextFile[];
  choiceOf: (file: TextFile) => TextChoice;
  onChoose: (files: TextFile[], choice: TextChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const name = folderOf(files[0]!.dirs) || t('folderNone');
  const common = choiceOf(files[0]!);
  const value = files.every((f) => choiceOf(f) === common) ? common : null;
  return (
    <li className="card" data-testid="text-folder">
      <div className="grow">
        <div className="row">
          <strong className="grow">{name}</strong>
          <ChoiceSelect
            label={t('textsFolderAs', { name })}
            value={value}
            onChange={(c) => onChoose(files, c)}
          />
        </div>
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="muted small">{t('textsFiles', { n: files.length })}</summary>
          {/* Bis zu 5000 Dateien: Zeilen erst, wenn jemand hineinsieht. */}
          {open && (
            <ul className="text-files">
              {files.map((f) => (
                <li key={f.id} className="row">
                  <span className="grow">{f.name}</span>
                  <ChoiceSelect
                    label={t('textsFileAs', { name: f.name })}
                    value={choiceOf(f)}
                    onChange={(c) => onChoose([f], c)}
                  />
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </li>
  );
}

function Problems({
  read,
  unused,
}: {
  read: TextRead;
  /** Bilder, die in keinem Text stehen. */ unused: number;
}) {
  const ignored = read.ignored + unused;
  const more = read.problems.length - PROBLEMS_SHOWN;
  return (
    <>
      {read.problems.length > 0 && (
        <ul className="drop-failed" role="alert">
          {read.problems.slice(0, PROBLEMS_SHOWN).map((p, i) => (
            <li key={i}>
              <strong>{p.name}</strong>: {t(PROBLEMS[p.problem])}
            </li>
          ))}
          {more > 0 && <li>{t('textsMoreProblems', { n: more })}</li>}
        </ul>
      )}
      {ignored > 0 && <p className="muted small">{t('textsIgnored', { n: ignored })}</p>}
    </>
  );
}

/** Reiter, in dem das meiste gelandet ist. */
function showResult(entries: readonly TextEntry[]): void {
  const tabs = { note: 'notes', handout: 'handouts', person: 'journal', place: 'journal' } as const;
  const count = { notes: 0, handouts: 0, journal: 0 };
  for (const e of entries) count[tabs[e.target]] += 1;
  const [tab] = (Object.entries(count) as [keyof typeof count, number][]).sort(
    (a, b) => b[1] - a[1],
  )[0]!;
  useGame.getState().setSidebarTab(tab);
}

function byFolder(files: readonly TextFile[]): TextFile[][] {
  const groups = new Map<string, TextFile[]>();
  for (const f of files) {
    const key = f.dirs.join('/');
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.values()];
}

function ImportForm({
  read,
  adventureId,
  onClose,
}: {
  read: TextRead;
  adventureId: string;
  onClose: () => void;
}) {
  const notes = useGame((s) => s.notes);
  const handouts = useGame((s) => s.handouts);
  const lore = useGame((s) => s.lore);
  const [choices, setChoices] = useState<Record<string, TextChoice>>(() =>
    Object.fromEntries(read.files.map((f) => [f.id, guessTarget(f.dirs)])),
  );
  const [skipKnown, setSkipKnown] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folders = useMemo(() => byFolder(read.files), [read]);
  const choiceOf = (f: TextFile): TextChoice => choices[f.id] ?? 'skip';
  const prepared = useMemo(() => prepareTexts(read.files, read.images), [read]);
  const { entries, known, cut } = useMemo(
    () =>
      buildEntries(prepared, (f) => choices[f.id] ?? 'skip', { notes, handouts, lore }, skipKnown),
    [prepared, choices, notes, handouts, lore, skipKnown],
  );
  const images = useMemo(() => {
    const used = new Set(usedImages(entries));
    return read.images.filter((i) => used.has(i.key));
  }, [entries, read]);
  /** Schon hochgeladen (Schlüssel → Datei): Nach einem Fehler geht es dort weiter. */
  const uploaded = useRef(new Map<string, string | null>());
  /** Bild, das gerade hochlädt. */
  const [progress, setProgress] = useState<number | null>(null);
  /** Eingelesen, aber diese Bilder nahm der Server nicht an. */
  const [lost, setLost] = useState<string[] | null>(null);
  const tooManyImages = images.length > ZIP_IMAGES_MAX;
  const limit = useMemo(() => importLimit(entries), [entries]);

  const choose = (files: TextFile[], choice: TextChoice) =>
    setChoices((old) => ({ ...old, ...Object.fromEntries(files.map((f) => [f.id, choice])) }));
  /** Fenster zu: Hochladen beenden und nichts mehr anlegen. */
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = uploaded.current;
      await uploadImages(
        images,
        done,
        (file) => uploadAsset(adventureId, file),
        setProgress,
        () => !live.current,
      );
      if (!live.current) return;
      setProgress(null);
      await importTexts(adventureId, withImageIds(entries, done));
      if (useGame.getState().adventure?.id === adventureId) showResult(entries);
      if (!live.current) return;
      const failed = images.filter((i) => !done.get(i.key)).map((i) => i.path);
      if (failed.length > 0) setLost(failed);
      else onClose();
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
      setBusy(false);
    }
  };

  if (lost)
    return (
      <div className="stack">
        <p className="error" role="alert">
          {t('textsImagesLost', { names: shortList(lost) })}
        </p>
        <div className="row end">
          <button type="button" autoFocus onClick={onClose}>
            {t('close')}
          </button>
        </div>
      </div>
    );

  return (
    <div className="stack" data-testid="text-import">
      <Problems read={read} unused={read.images.length - images.length} />
      {read.files.length === 0 ? (
        <p className="empty">{t('textsNone')}</p>
      ) : (
        <>
          <p className="muted small">{t('textsHint')}</p>
          <ul className="cards">
            {folders.map((files) => (
              <FolderChoice
                key={files[0]!.id}
                files={files}
                choiceOf={choiceOf}
                onChoose={choose}
              />
            ))}
          </ul>
          <label className="check">
            <input
              type="checkbox"
              checked={skipKnown}
              onChange={(e) => setSkipKnown(e.target.checked)}
            />{' '}
            {t('textsSkipKnown')}
            {known > 0 && ` (${known})`}
          </label>
          {images.length > 0 && (
            <p className="muted small">{t('textsImages', { n: images.length })}</p>
          )}
          {tooManyImages && (
            <p className="error" role="alert">
              {t('textsTooManyImages', { n: images.length, max: ZIP_IMAGES_MAX })}
            </p>
          )}
          {cut.length > 0 && (
            <p className="error" role="alert">
              {t('textsCut', { names: shortList(cut) })}
            </p>
          )}
          {limit && (
            <p className="error" role="alert">
              {limit === 'count'
                ? t('textsTooMany', { n: entries.length, max: TEXT_IMPORT_MAX })
                : t('textsTooLarge')}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
      <div className="row end">
        <button type="button" className="secondary" onClick={onClose}>
          {t('cancel')}
        </button>
        <button
          type="button"
          disabled={busy || limit !== null || tooManyImages || entries.length === 0}
          onClick={() => void submit()}
        >
          {progress !== null
            ? t('textsImageProgress', { n: progress, total: images.length })
            : busy
              ? t('loading')
              : t('textsImport', { n: entries.length })}
        </button>
      </div>
    </div>
  );
}

/** Markdown-Dateien einlesen (nur SL): je Ordner oder Datei wählen, was daraus wird. */
export default function TextImportDialog({
  files,
  onClose,
}: {
  files: File[];
  onClose: () => void;
}) {
  const adventureId = useGame((s) => s.adventure?.id);
  const [read, setRead] = useState<TextRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    readTextFiles(files).then(
      (r) => live && setRead(r),
      (e: Error) => {
        console.error('reading texts failed', e);
        if (live) setError(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [files]);
  return (
    <Modal title={t('textsTitle')} onClose={onClose}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!read && !error && <p className="muted">{t('loading')}</p>}
      {read && adventureId && (
        <ImportForm read={read} adventureId={adventureId} onClose={onClose} />
      )}
    </Modal>
  );
}
