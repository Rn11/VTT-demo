import { useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  FOLDER_MAX,
  groupByFolder,
  SORTED_KINDS,
  type FolderGroup,
  type FolderKind,
  type SortedKind,
} from '@vtt/shared';
import { closedFolders, setFolderClosed } from '../lib/folders';
import { send } from '../lib/socket';
import { folderDrop } from '../lib/sortDrag';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

const STORE_KEYS = {
  handout: 'handouts',
  note: 'notes',
  scene: 'scenes',
  character: 'characters',
  lore: 'lore',
} as const satisfies Record<FolderKind, string>;

const sortedKind = (kind: FolderKind): SortedKind | null =>
  SORTED_KINDS.find((k) => k === kind) ?? null;

/** Vorhandene Ordnernamen als Vorschläge. */
function useFolderNames(kind: FolderKind): string[] {
  const items = useGame((s) => s[STORE_KEYS[kind]]);
  return groupByFolder<{ folder?: string }>(Object.values(items)).flatMap((g) =>
    g.name ? [g.name] : [],
  );
}

/** Ordner wählen oder neu benennen (leer = kein Ordner). */
export function FolderField({
  kind,
  value,
  onChange,
  commitOnBlur = false,
}: {
  kind: FolderKind;
  value: string;
  onChange: (folder: string) => void;
  /** Erst beim Verlassen des Feldes melden (Bearbeiten direkt in der Liste). */
  commitOnBlur?: boolean;
}) {
  const names = useFolderNames(kind);
  const listId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onChange(draft.trim());
    setDraft(null);
  };
  return (
    <label className={commitOnBlur ? 'inline' : undefined}>
      {t('folder')}{' '}
      <input
        list={listId}
        value={draft ?? value}
        maxLength={FOLDER_MAX}
        placeholder={t('folderNone')}
        onChange={(e) => (commitOnBlur ? setDraft(e.target.value) : onChange(e.target.value))}
        onBlur={commitOnBlur ? commit : undefined}
        onKeyDown={(e) => commitOnBlur && e.key === 'Enter' && e.currentTarget.blur()}
      />
      <datalist id={listId}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </label>
  );
}

/** Umbenennen (leer lassen = auflösen, vorhandener Name = zusammenlegen). */
function FolderTools({ kind, name }: { kind: FolderKind; name: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const rename = (to: string) => send({ type: 'folder.rename', kind, from: name, to });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draft?.trim()) rename(draft.trim());
    setDraft(null);
  };
  if (draft === null)
    return (
      <div className="row folder-tools">
        <button type="button" className="link" onClick={() => setDraft(name)}>
          {t('folderRename')}
        </button>
        <button
          type="button"
          className="link"
          title={t('folderDissolveHint')}
          onClick={() => rename('')}
        >
          {t('folderDissolve')}
        </button>
      </div>
    );
  return (
    <form className="row folder-tools" onSubmit={submit}>
      <input
        className="grow"
        value={draft}
        maxLength={FOLDER_MAX}
        aria-label={t('folderName')}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="submit" className="small">
        {t('save')}
      </button>
      <button type="button" className="small secondary" onClick={() => setDraft(null)}>
        {t('cancel')}
      </button>
    </form>
  );
}

interface FolderListProps<T> {
  kind: FolderKind;
  items: T[];
  children: (item: T) => ReactNode;
  listClass?: string;
}

/** Kartenliste nach Ordnern; auf- und zugeklappt merkt sich das Gerät. */
export function FolderList<T extends { folder?: string }>({
  kind,
  items,
  children,
  listClass = 'cards',
}: FolderListProps<T>) {
  const advId = useGame((s) => s.adventure?.id ?? '');
  const [closed] = useState(() => closedFolders(advId, kind));
  const sorted = sortedKind(kind);
  const groups = groupByFolder(items);
  const folder = (g: FolderGroup<T>) => (
    <details
      key={`f:${g.name}`}
      className="folder"
      data-testid="folder"
      // Nur der Anfangszustand: `closed` ändert sich nicht, danach klappt das Element selbst.
      open={!closed.includes(g.name)}
      onToggle={(e) => setFolderClosed(advId, kind, g.name, !e.currentTarget.open)}
    >
      <summary {...(sorted && folderDrop(sorted, g.name))}>
        <Icon name="folder" /> <span className="grow">{g.name}</span>
        <span className="muted small">{g.items.length}</span>
      </summary>
      <FolderTools kind={kind} name={g.name} />
      <ul className={listClass}>{g.items.map(children)}</ul>
    </details>
  );
  return (
    <div className="folders">
      {groups.map((g) =>
        g.name ? (
          folder(g)
        ) : (
          <ul key="none" className={listClass}>
            {g.items.map(children)}
          </ul>
        ),
      )}
      {sorted && groups.length > 0 && groups.every((g) => g.name) && (
        <p className="folder-out muted small" {...folderDrop(sorted, '')}>
          {t('folderOut')}
        </p>
      )}
    </div>
  );
}
