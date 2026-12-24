import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ASSET_NAME_MAX,
  parseTags,
  TAG_MAX,
  TAGS_MAX,
  tagsOf,
  type Asset,
  type CleanupResult,
  type RetagResult,
  type StorageReport,
} from '@vtt/shared';
import { api, assetUrl } from '../lib/api';
import { fileSize } from '../lib/fileSize';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { useAssetFilter } from './AssetFilter';
import { Icon } from './Icon';
import { Modal } from './ui';

type FileEntry = Asset & { size: number; used: boolean };

const TAGS_INPUT_MAX = TAGS_MAX * (TAG_MAX + 2);

function EditFile({
  file,
  adventureId,
  allTags,
  onClose,
}: {
  file: Asset;
  adventureId: string;
  allTags: string[];
  onClose: () => void;
}) {
  const [name, setName] = useState(file.name);
  const [tags, setTags] = useState(file.tags.join(', '));
  const [error, setError] = useState<string | null>(null);
  const current = parseTags(tags);
  const has = (tag: string) => current.some((x) => x.toLowerCase() === tag.toLowerCase());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    api
      .patch(`/api/adventures/${adventureId}/assets/${file.id}`, { name, tags: current })
      .then(onClose)
      .catch((err: Error) => setError(err.message));
  };
  return (
    <form
      className="stack storage-edit"
      aria-label={`${t('storageEdit')}: ${file.name}`}
      onSubmit={submit}
    >
      <label>
        {t('name')}
        <input
          value={name}
          maxLength={ASSET_NAME_MAX}
          required
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        {t('assetTags')}
        <input
          value={tags}
          maxLength={TAGS_INPUT_MAX}
          placeholder={t('assetTagsHint')}
          onChange={(e) => setTags(e.target.value)}
        />
      </label>
      {allTags.some((x) => !has(x)) && current.length < TAGS_MAX && (
        <div className="tag-list" role="group" aria-label={t('assetTagsKnown')}>
          {allTags
            .filter((x) => !has(x))
            .map((x) => (
              <button
                key={x}
                type="button"
                className="small secondary"
                onClick={() => setTags([...current, x].join(', '))}
              >
                + {x}
              </button>
            ))}
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      <div className="row end">
        <button type="button" className="secondary" onClick={onClose}>
          {t('cancel')}
        </button>
        <button type="submit" disabled={!name.trim()}>
          {t('save')}
        </button>
      </div>
    </form>
  );
}

/** Schlagworte aller ausgewählten Dateien: neue dazu, vorhandene weg. */
function TagPicked({
  files,
  allTags,
  busy,
  onChange,
}: {
  files: FileEntry[];
  allTags: string[];
  busy: boolean;
  onChange: (change: { add?: string[]; remove?: string[] }) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const add = parseTags(text);
  const title = t('storageRetag', { n: files.length });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (add.length) void onChange({ add }).then((ok) => ok && setText(''));
  };
  return (
    <form className="stack storage-edit" aria-label={title} onSubmit={submit}>
      <label>
        {title}
        <input
          value={text}
          maxLength={TAGS_INPUT_MAX}
          placeholder={t('assetTagsHint')}
          list="storage-tags"
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <datalist id="storage-tags">
        {allTags.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <div className="row tag-list">
        <button type="submit" className="small" disabled={busy || !add.length}>
          {t('storageTagAdd')}
        </button>
        {tagsOf(files).map((x) => (
          <button
            key={x}
            type="button"
            className="small secondary"
            disabled={busy}
            aria-label={`${t('storageTagRemove')}: ${x}`}
            title={t('storageTagRemove')}
            onClick={() => void onChange({ remove: [x] })}
          >
            {x} ×
          </button>
        ))}
      </div>
    </form>
  );
}

/** Dateien des Abenteuers: Größe, Verwendung, Name und Schlagworte; Unbenutztes löschen (nur SL). */
export function StorageDialog({
  adventureId,
  onClose,
}: {
  adventureId: string;
  onClose: () => void;
}) {
  const assets = useGame((s) => s.assets);
  const [report, setReport] = useState<StorageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyUnused, setOnlyUnused] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  // Neu messen, wenn Dateien dazukommen oder verschwinden (nicht beim Umbenennen).
  const ids = Object.keys(assets).sort().join(' ');
  useEffect(() => {
    let alive = true;
    api
      .get<StorageReport>(`/api/adventures/${adventureId}/storage`)
      .then((r) => {
        if (!alive) return;
        setReport(r);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [adventureId, ids]);

  const files = useMemo<FileEntry[]>(
    () =>
      (report?.files ?? [])
        .flatMap(({ id, size, used }) => {
          const asset = assets[id];
          return asset ? [{ ...asset, size, used }] : [];
        })
        .sort((a, b) => b.size - a.size),
    [report, assets],
  );
  const unused = files.filter((f) => !f.used);
  const { shown, bar } = useAssetFilter(onlyUnused ? unused : files);
  const bytes = (list: FileEntry[]) => fileSize(list.reduce((n, f) => n + f.size, 0));
  const selectable = shown.filter((f) => !f.used);
  // Nur Sichtbares: Was Suche oder Schlagwort ausblendet, wird nie mitgelöscht.
  const chosen = shown.filter((f) => picked.includes(f.id));
  const selected = chosen.filter((f) => !f.used);
  const allPicked = selectable.length > 0 && selected.length === selectable.length;
  const allShown = shown.length > 0 && chosen.length === shown.length;
  const allTags = tagsOf(files);

  /** Sichtbares zur Auswahl nehmen oder, wenn schon alles gewählt ist, herausnehmen. */
  const togglePicked = (list: FileEntry[], all: boolean) => {
    const visible = list.map((f) => f.id);
    setPicked((p) =>
      all ? p.filter((id) => !visible.includes(id)) : [...new Set([...p, ...visible])],
    );
  };

  const retag = async (change: { add?: string[]; remove?: string[] }) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<RetagResult>(`/api/adventures/${adventureId}/assets/tags`, {
        ids: chosen.map((f) => f.id),
        ...change,
      });
      setDone(
        t('storageRetagged', { n: r.changed }) +
          (r.full > 0 ? ` ${t('storageTagsFull', { n: r.full })}` : ''),
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('storageDeleteConfirm', { n: selected.length, size: bytes(selected) })))
      return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<CleanupResult>(`/api/adventures/${adventureId}/storage/cleanup`, {
        ids: selected.map((f) => f.id),
      });
      const kept = selected.length - r.deleted;
      setDone(
        t('storageDeleted', { n: r.deleted, size: fileSize(r.freed) }) +
          (kept > 0 ? ` ${t('storageKept', { n: kept })}` : ''),
      );
      setPicked([]);
      // Blieb etwas übrig, stimmt „unbenutzt“ nicht mehr.
      setReport(await api.get<StorageReport>(`/api/adventures/${adventureId}/storage`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t('storageTitle')} onClose={onClose}>
      <div className="stack" data-testid="storage">
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {!report && !error && <p className="muted">{t('loading')}</p>}
        {report && (
          <>
            <p data-testid="storage-total">
              {t('storageTotal', { n: files.length, size: fileSize(report.total) })}{' '}
              {t('storageUnusedTotal', { n: unused.length, size: bytes(unused) })}
            </p>
            {bar}
            <div className="row storage-tools">
              <label className="check grow">
                <input
                  type="checkbox"
                  checked={onlyUnused}
                  onChange={(e) => setOnlyUnused(e.target.checked)}
                />{' '}
                {t('storageOnlyUnused')}
              </label>
              <button
                type="button"
                className="secondary small"
                disabled={selectable.length === 0}
                onClick={() => togglePicked(selectable, allPicked)}
              >
                {t(allPicked ? 'storagePickNone' : 'storagePickAll')}
              </button>
              {!onlyUnused && unused.length < files.length && (
                <button
                  type="button"
                  className="secondary small"
                  disabled={shown.length === 0}
                  onClick={() => togglePicked(shown, allShown)}
                >
                  {t(allShown ? 'storagePickNone' : 'storagePickShown')}
                </button>
              )}
              <button
                type="button"
                className="danger small"
                disabled={busy || selected.length === 0}
                onClick={() => void remove()}
              >
                {t('storageDelete', { n: selected.length })}
              </button>
            </div>
            {chosen.length > 0 && (
              <TagPicked files={chosen} allTags={allTags} busy={busy} onChange={retag} />
            )}
            {done && (
              <p className="muted" role="status">
                {done}
              </p>
            )}
            <ul className="tracks storage-list">
              {shown.map((f) => (
                <li key={f.id} data-testid="storage-file">
                  <input
                    type="checkbox"
                    aria-label={`${t('storagePick')}: ${f.name}`}
                    title={f.used ? t('storageUsedHint') : undefined}
                    checked={picked.includes(f.id)}
                    onChange={() =>
                      setPicked((p) =>
                        p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id],
                      )
                    }
                  />
                  {f.kind === 'audio' ? (
                    <span className="storage-thumb">
                      <Icon name="music" />
                    </span>
                  ) : (
                    <img
                      className="storage-thumb"
                      src={assetUrl(f.id, true)}
                      alt=""
                      loading="lazy"
                    />
                  )}
                  {editing === f.id ? (
                    <EditFile
                      file={f}
                      adventureId={adventureId}
                      allTags={allTags}
                      onClose={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <span className="grow storage-name">
                        {f.name}{' '}
                        {f.tags.map((x) => (
                          <span key={x} className="tag">
                            {x}
                          </span>
                        ))}
                      </span>
                      {!f.used && <span className="badge warn">{t('storageUnused')}</span>}
                      <span className="muted small nowrap">{fileSize(f.size)}</span>
                      <button
                        type="button"
                        className="icon"
                        title={t('storageEdit')}
                        aria-label={`${t('storageEdit')}: ${f.name}`}
                        onClick={() => setEditing(f.id)}
                      >
                        <Icon name="pencil" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <p className="muted small">{t('storageHint')}</p>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Knopf, der die Speicherübersicht öffnet. */
export function StorageButton() {
  const adventureId = useGame((s) => s.adventure?.id);
  const [open, setOpen] = useState(false);
  if (!adventureId) return null;
  return (
    <>
      <button type="button" className="secondary small" onClick={() => setOpen(true)}>
        <Icon name="folder" /> {t('storageOpen')}
      </button>
      {open && <StorageDialog adventureId={adventureId} onClose={() => setOpen(false)} />}
    </>
  );
}
