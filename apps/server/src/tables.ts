import { randomInt } from 'node:crypto';
import { TABLE_EVENT_KEY, type ClientMessage, type ServerMessage } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toRollTable } from './repo';
import type { Rooms } from './rooms';
import { ActionError, type NewMessage } from './actions';

export type TableMessage = Extract<ClientMessage, { type: `table.${string}` }>;

export interface TableCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  post: (m: NewMessage) => void;
  /** Antwort nur an die anfragende Verbindung. */
  reply: (m: ServerMessage) => void;
}

const clean = (rows: string[]) => rows.map((r) => r.trim()).filter(Boolean);

export function handleTable(ctx: TableCtx, msg: TableMessage): void {
  const { db, rooms, advId } = ctx;
  const table = (id: string) =>
    getOne(db, 'roll_tables', toRollTable, id, advId) ??
    (() => {
      throw new ActionError('notFound', { what: 'table' });
    })();

  switch (msg.type) {
    case 'table.create': {
      const id = newId();
      db.prepare(
        'INSERT INTO roll_tables (id, adventure_id, name, rows, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run(id, advId, msg.name, JSON.stringify(clean(msg.rows)), Date.now());
      rooms.broadcastEntity(advId, 'rollTable', table(id));
      return;
    }
    case 'table.update': {
      const t = table(msg.id);
      db.prepare('UPDATE roll_tables SET name = ?, rows = ?, updated_at = ? WHERE id = ?').run(
        msg.name ?? t.name,
        JSON.stringify(msg.rows ? clean(msg.rows) : t.rows),
        Date.now(),
        msg.id,
      );
      rooms.broadcastEntity(advId, 'rollTable', table(msg.id));
      return;
    }
    case 'table.delete':
      table(msg.id);
      db.prepare('DELETE FROM roll_tables WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'rollTable', msg.id);
      return;
    case 'table.roll': {
      const t = table(msg.id);
      if (t.rows.length === 0) throw new ActionError('tableEmpty');
      // Nur ein Vorschlag an die würfelnde SL; ins Protokoll kommt erst die Übernahme.
      ctx.reply({
        type: 'tableResult',
        tableId: t.id,
        index: randomInt(0, t.rows.length),
        hidden: msg.hidden,
      });
      return;
    }
    case 'table.accept': {
      const t = table(msg.id);
      const result = t.rows[msg.index];
      if (result === undefined) throw new ActionError('notFound', { what: 'table' });
      ctx.post({
        kind: 'event',
        text: `${t.name}: ${result}`,
        i18n: { key: TABLE_EVENT_KEY, params: { table: t.name, result } },
        roll: null,
        hidden: msg.hidden,
        characterName: null,
        target: null,
      });
      return;
    }
  }
}
