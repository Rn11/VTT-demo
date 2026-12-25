import {
  compareSheets,
  type Character,
  type ClientMessage,
  type FolderKind,
  type Scene,
} from '@vtt/shared';
import { ActionError } from './actions';
import { tx, type Db } from './db';
import { allScenes, getOne, toCharacter, toHandout, toNote, toScene } from './repo';
import type { Rooms } from './rooms';

type Row = Record<string, unknown>;
interface FolderCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

const TABLES = {
  handout: 'handouts',
  note: 'notes',
  scene: 'scenes',
  character: 'characters',
  lore: 'lore',
} as const satisfies Record<FolderKind, string>;

/** Zusammenlegen: von Hand sortierte Bögen kommen in ihrer Reihenfolge hinter die des Ziels. */
function appendSorted(db: Db, advId: string, from: string, to: string): void {
  const { m } = db
    .prepare(
      'SELECT COALESCE(MAX(sort), -1) AS m FROM characters WHERE adventure_id = ? AND folder = ?',
    )
    .get(advId, to) as { m: number };
  db.prepare(
    'UPDATE characters SET sort = sort + ? WHERE adventure_id = ? AND folder = ? AND sort IS NOT NULL',
  ).run(Number(m) + 1, advId, from);
}

/** Ordner umbenennen, zusammenlegen oder (leerer Name) auflösen. Rechte prüft `actions.ts` (nur SL). */
export function renameFolder(
  { db, rooms, advId }: FolderCtx,
  msg: Extract<ClientMessage, { type: 'folder.rename' }>,
): void {
  if (msg.from === msg.to) return;
  if (msg.kind === 'character') appendSorted(db, advId, msg.from, msg.to);
  // `updated_at` bleibt: Aufräumen soll die Reihenfolge nicht ändern.
  const rows = db
    .prepare(
      `UPDATE ${TABLES[msg.kind]} SET folder = ? WHERE adventure_id = ? AND folder = ? RETURNING *`,
    )
    .all(msg.to, advId, msg.from) as Row[];
  // Ordner kennt nur die SL: Spieler bekommen dabei keine Nachricht.
  if (msg.kind === 'lore') {
    rooms.broadcastLore(
      advId,
      rows.map((r) => String(r.id)),
    );
    return;
  }
  for (const r of rows) {
    if (msg.kind === 'handout') rooms.broadcastEntity(advId, 'handout', toHandout(r));
    else if (msg.kind === 'note') rooms.broadcastEntity(advId, 'note', toNote(r));
    else if (msg.kind === 'scene') rooms.broadcastEntity(advId, 'scene', toScene(r));
    else rooms.broadcastEntity(advId, 'character', toCharacter(r));
  }
}

type PlaceMessage = Extract<ClientMessage, { type: 'folder.place' }>;
type Entry = Scene | Character;

const inFolder = (e: Entry, folder: string): boolean => (e.folder ?? '') === folder;

/**
 * Einträge, unter denen neu nummeriert wird: Szenen durchgehend (ihre Reihenfolge gilt auch in
 * Auswahllisten ohne Ordner), Bögen nur im Zielordner; andere Ordner bleiben nach Namen sortiert.
 */
function neighbours({ db, advId }: FolderCtx, msg: PlaceMessage): Entry[] {
  if (msg.kind === 'scene') return allScenes(db, advId);
  const rows = db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND folder = ? ORDER BY rowid')
    .all(advId, msg.folder) as Row[];
  return rows.map(toCharacter).sort(compareSheets);
}

function indexFor(rest: readonly Entry[], msg: PlaceMessage): number {
  if (msg.before) {
    const at = rest.findIndex((e) => e.id === msg.before && inFolder(e, msg.folder));
    if (at < 0) throw new ActionError('notFound', { what: msg.kind });
    return at;
  }
  const last = rest.findLastIndex((e) => inFolder(e, msg.folder));
  return last < 0 ? rest.length : last + 1;
}

/** Szene oder Bogen in einen Ordner legen und dort einsortieren. Rechte prüft `actions.ts` (nur SL). */
export function placeEntry(ctx: FolderCtx, msg: PlaceMessage): void {
  const { db, rooms, advId } = ctx;
  const find = (id: string): Entry | null =>
    msg.kind === 'scene'
      ? getOne(db, 'scenes', toScene, id, advId)
      : getOne(db, 'characters', toCharacter, id, advId);
  const moved = find(msg.id);
  if (!moved) throw new ActionError('notFound', { what: msg.kind });
  if (msg.before === msg.id) return;
  const table = TABLES[msg.kind];
  const changed = tx(db, (): string[] => {
    const newFolder = !inFolder(moved, msg.folder);
    if (newFolder)
      db.prepare(`UPDATE ${table} SET folder = ? WHERE id = ?`).run(msg.folder, msg.id);
    if (msg.before === undefined) {
      if (!newFolder) return [];
      // Der alte Platz galt nur im alten Ordner.
      if (msg.kind === 'character')
        db.prepare('UPDATE characters SET sort = NULL WHERE id = ?').run(msg.id);
      return [msg.id];
    }
    const rest = neighbours(ctx, msg).filter((e) => e.id !== msg.id);
    const at = indexFor(rest, msg);
    const order = [...rest.slice(0, at), moved, ...rest.slice(at)];
    const setSort = db.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`);
    return order.flatMap((e, i) => {
      if (e.sort !== i) setSort.run(i, e.id);
      return e.sort !== i || (newFolder && e.id === msg.id) ? [e.id] : [];
    });
  });
  for (const id of changed) {
    const entry = find(id);
    if (!entry) continue;
    if (msg.kind === 'scene') rooms.broadcastEntity(advId, 'scene', entry as Scene);
    else rooms.broadcastEntity(advId, 'character', entry as Character);
  }
}
