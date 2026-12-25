import { MAX_PLAYER_NOTES, type ClientMessage, type PlayerNote } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { toPlayerNote } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { keepImages } from './textImages';

export type PlayerNoteMessage = Extract<ClientMessage, { type: `playerNote.${string}` }>;

interface PlayerNoteCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/**
 * Eigene Notizen der Spieler. Nur der Verfasser selbst schreibt, auch Geteiltes; ein Vertreter
 * (standIn.ts) kommt nicht heran, darum zählt hier die Spieler-ID und nicht `owns`. Fremde IDs
 * enden wie unbekannte. Nichts davon steht im Protokoll, im Export oder im Zustandsbericht.
 */
export function handlePlayerNote(ctx: PlayerNoteCtx, msg: PlayerNoteMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (viewer.role !== 'player') throw new ActionError('forbidden');
  const { playerId } = viewer;
  const own = (id: string): PlayerNote => {
    const row = db
      .prepare('SELECT * FROM player_notes WHERE id = ? AND adventure_id = ? AND player_id = ?')
      .get(id, advId, playerId) as Record<string, unknown> | undefined;
    if (!row) throw new ActionError('notFound', { what: 'note' });
    return toPlayerNote(row);
  };

  switch (msg.type) {
    case 'playerNote.create': {
      const { n } = db
        .prepare('SELECT COUNT(*) AS n FROM player_notes WHERE player_id = ?')
        .get(playerId) as { n: number };
      if (Number(n) >= MAX_PLAYER_NOTES) throw new ActionError('tooManyPlayerNotes');
      const id = newId();
      db.prepare(
        'INSERT INTO player_notes (id, adventure_id, player_id, title, body, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, advId, playerId, msg.title, keepImages(ctx, '', msg.body), Date.now());
      rooms.broadcastEntity(advId, 'playerNote', own(id));
      return;
    }
    case 'playerNote.update': {
      const old = own(msg.id);
      const next = {
        title: msg.title ?? old.title,
        body: msg.body === undefined ? old.body : keepImages(ctx, old.body, msg.body),
        shared: msg.shared ?? old.shared,
      };
      const written = next.title !== old.title || next.body !== old.body;
      if (!written && next.shared === old.shared) return;
      db.prepare(
        'UPDATE player_notes SET title = ?, body = ?, shared = ?, updated_at = ? WHERE id = ?',
      ).run(
        next.title,
        next.body,
        next.shared ? 1 : 0,
        written ? Date.now() : old.updatedAt,
        old.id,
      );
      rooms.broadcastEntity(advId, 'playerNote', own(old.id));
      return;
    }
    case 'playerNote.delete': {
      const { id } = own(msg.id);
      db.prepare('DELETE FROM player_notes WHERE id = ?').run(id);
      // Geht nur an Verbindungen, die den Eintrag kennen (rooms.ts, `track`).
      rooms.broadcastRemove(advId, 'playerNote', id);
      return;
    }
  }
}
