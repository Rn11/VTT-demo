import { randomInt } from 'node:crypto';
import type { ClientMessage } from '@vtt/shared';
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
}

const clean = (rows: string[]) => rows.map((r) => r.trim()).filter(Boolean);

export function handleTable(ctx: TableCtx, msg: TableMessage): void {
  const { db, rooms, advId } = ctx;
  const table = (id: string) =>
    getOne(db, 'roll_tables', toRollTable, id, advId) ??
    (() => {
      throw new ActionError('Tabelle nicht gefunden.');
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
      if (t.rows.length === 0) throw new ActionError('Die Tabelle ist leer.');
      const n = t.rows.length;
      const value = randomInt(1, n + 1);
      ctx.post({
        kind: 'roll',
        text: `${t.name}: ${t.rows[value - 1]}`,
        roll: {
          expression: `d${n}`,
          terms: [
            {
              type: 'dice',
              sign: 1,
              count: 1,
              sides: n,
              keep: null,
              rolls: [{ value, kept: true }],
              subtotal: value,
            },
          ],
          total: value,
        },
        hidden: msg.hidden,
        characterName: null,
        target: null,
      });
      return;
    }
  }
}
