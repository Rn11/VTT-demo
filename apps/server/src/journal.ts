import { MAX_JOURNAL_ENTRIES, type ClientMessage } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toJournal } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { keepImages } from './textImages';

export type JournalMessage = Extract<ClientMessage, { type: `journal.${string}` }>;

export interface JournalCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/** Gemeinsames Tagebuch: SL und Spieler legen an, ändern und löschen gleichberechtigt. */
export function handleJournal(ctx: JournalCtx, msg: JournalMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  const entry = (id: string) =>
    getOne(db, 'journal', toJournal, id, advId) ??
    (() => {
      throw new ActionError('notFound', { what: 'journal' });
    })();

  switch (msg.type) {
    case 'journal.create': {
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM journal WHERE adventure_id = ?')
        .get(advId) as { n: number };
      if (Number(count.n) >= MAX_JOURNAL_ENTRIES) throw new ActionError('tooManyJournal');
      const id = newId();
      db.prepare(
        'INSERT INTO journal (id, adventure_id, title, body, edited_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, advId, msg.title, keepImages(ctx, '', msg.body), viewer.name, Date.now());
      rooms.broadcastEntity(advId, 'journal', entry(id));
      return;
    }
    case 'journal.update': {
      const e = entry(msg.id);
      const title = msg.title ?? e.title;
      const body = msg.body === undefined ? e.body : keepImages(ctx, e.body, msg.body);
      if (title === e.title && body === e.body) return; // nichts geändert: kein Schreiben, kein Broadcast
      db.prepare(
        'UPDATE journal SET title = ?, body = ?, edited_by = ?, updated_at = ? WHERE id = ? AND adventure_id = ?',
      ).run(title, body, viewer.name, Date.now(), msg.id, advId);
      rooms.broadcastEntity(advId, 'journal', entry(msg.id));
      return;
    }
    case 'journal.delete': {
      entry(msg.id);
      db.prepare('DELETE FROM journal WHERE id = ? AND adventure_id = ?').run(msg.id, advId);
      rooms.broadcastRemove(advId, 'journal', msg.id);
      return;
    }
  }
}
