import type { ClientMessage } from '@vtt/shared';
import type { Db } from './db';
import { toHandout, toNote } from './repo';
import type { Rooms } from './rooms';

type Row = Record<string, unknown>;

/** Ordner umbenennen, zusammenlegen oder (leerer Name) auflösen. Rechte prüft `actions.ts` (nur SL). */
export function renameFolder(
  { db, rooms, advId }: { db: Db; rooms: Rooms; advId: string },
  msg: Extract<ClientMessage, { type: 'folder.rename' }>,
): void {
  if (msg.from === msg.to) return;
  // `updated_at` bleibt: Aufräumen soll die Reihenfolge nicht ändern.
  const table = msg.kind === 'handout' ? 'handouts' : 'notes';
  const rows = db
    .prepare(`UPDATE ${table} SET folder = ? WHERE adventure_id = ? AND folder = ? RETURNING *`)
    .all(msg.to, advId, msg.from) as Row[];
  for (const r of rows) {
    if (msg.kind === 'handout') rooms.broadcastEntity(advId, 'handout', toHandout(r));
    else rooms.broadcastEntity(advId, 'note', toNote(r));
  }
}
