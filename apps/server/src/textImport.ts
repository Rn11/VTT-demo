import { MAX_LORE, TEXTS_PER_ADVENTURE, type TextEntry } from '@vtt/shared';
import { ActionError } from './actions';
import { newId, tx, type Db } from './db';
import type { Rooms } from './rooms';

interface TextCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

const TABLES = { note: 'notes', handout: 'handouts', person: 'lore', place: 'lore' } as const;
type Table = (typeof TABLES)[keyof typeof TABLES];
const LIMITS: Record<Table, number> = {
  notes: TEXTS_PER_ADVENTURE,
  handouts: TEXTS_PER_ADVENTURE,
  lore: MAX_LORE,
};

function checkRoom({ db, advId }: TextCtx, entries: readonly TextEntry[]): void {
  for (const table of Object.keys(LIMITS) as Table[]) {
    const added = entries.filter((e) => TABLES[e.target] === table).length;
    if (added === 0) continue;
    const { n } = db
      .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE adventure_id = ?`)
      .get(advId) as { n: number };
    if (Number(n) + added > LIMITS[table])
      throw new ActionError(table === 'lore' ? 'tooManyLore' : 'tooManyTexts', {
        max: LIMITS[table],
      });
  }
}

/**
 * Eingelesene Texte anlegen, ganz oder gar nicht. Alles beginnt verdeckt: Handouts ohne Freigabe,
 * Personen und Orte nicht aufgedeckt, ihr Text im SL-Teil. Rechte prüft die Route (nur SL).
 */
export function importTexts(ctx: TextCtx, entries: readonly TextEntry[]): void {
  const { db, rooms, advId } = ctx;
  tx(db, () => {
    checkRoom(ctx, entries);
    const note = db.prepare(
      'INSERT INTO notes (id, adventure_id, title, body, scene_id, folder, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)',
    );
    const handout = db.prepare(
      "INSERT INTO handouts (id, adventure_id, title, body, asset_id, visibility, folder, updated_at) VALUES (?, ?, ?, ?, NULL, 'none', ?, ?)",
    );
    const lore = db.prepare(
      "INSERT INTO lore (id, adventure_id, kind, name, line, gm_text, folder, shown) VALUES (?, ?, ?, ?, '', ?, ?, 0)",
    );
    // Die Listen zeigen Neues zuerst: rückwärts gezählt steht das Eingelesene in seiner Reihenfolge.
    const now = Date.now();
    entries.forEach((e, i) => {
      if (e.target === 'note') note.run(newId(), advId, e.title, e.body, e.folder, now - i);
      else if (e.target === 'handout')
        handout.run(newId(), advId, e.title, e.body, e.folder, now - i);
      else lore.run(newId(), advId, e.target, e.title, e.body, e.folder);
    });
  });
  rooms.broadcastHiddenBatch(advId);
}
