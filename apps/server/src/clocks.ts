import { MAX_CLOCKS, clampFilled, type ClientMessage } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toClock } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

export type ClockMessage = Extract<ClientMessage, { type: `clock.${string}` }>;

export interface ClockCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

export function handleClock(ctx: ClockCtx, msg: ClockMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  const isGm = viewer.role === 'gm';
  const clock = (id: string) => {
    const c = getOne(db, 'clocks', toClock, id, advId);
    // Verdeckte Uhren gibt es für Spieler nicht (verrät keine Existenz).
    if (!c || (!isGm && !c.visible)) throw new ActionError('notFound', { what: 'clock' });
    return c;
  };
  if (!isGm && msg.type !== 'clock.tick') throw new ActionError('forbidden');

  switch (msg.type) {
    case 'clock.create': {
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM clocks WHERE adventure_id = ?')
        .get(advId) as {
        n: number;
      };
      if (Number(count.n) >= MAX_CLOCKS) throw new ActionError('tooManyClocks');
      const id = newId();
      db.prepare(
        'INSERT INTO clocks (id, adventure_id, name, segments, filled, visible, players_can_edit, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)',
      ).run(
        id,
        advId,
        msg.name,
        msg.segments,
        msg.visible ? 1 : 0,
        msg.playersCanEdit ? 1 : 0,
        Date.now(),
      );
      rooms.broadcastCreated(advId, 'clock', clock(id));
      return;
    }
    case 'clock.update': {
      const c = clock(msg.id);
      const segments = msg.segments ?? c.segments;
      db.prepare(
        'UPDATE clocks SET name = ?, segments = ?, filled = ?, visible = ?, players_can_edit = ? WHERE id = ?',
      ).run(
        msg.name ?? c.name,
        segments,
        clampFilled(c.filled, segments),
        (msg.visible ?? c.visible) ? 1 : 0,
        (msg.playersCanEdit ?? c.playersCanEdit) ? 1 : 0,
        msg.id,
      );
      rooms.broadcastChanged(advId, 'clock', c, clock(msg.id));
      return;
    }
    case 'clock.tick': {
      const c = clock(msg.id);
      if (!isGm && !c.playersCanEdit) throw new ActionError('forbidden');
      db.prepare('UPDATE clocks SET filled = ? WHERE id = ?').run(
        clampFilled(c.filled + msg.delta, c.segments),
        msg.id,
      );
      rooms.broadcastChanged(advId, 'clock', c, clock(msg.id));
      return;
    }
    case 'clock.delete': {
      const c = clock(msg.id);
      db.prepare('DELETE FROM clocks WHERE id = ?').run(msg.id);
      rooms.broadcastRemoveVisible(advId, 'clock', c);
      return;
    }
  }
}
