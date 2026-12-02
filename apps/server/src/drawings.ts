import {
  DRAWING_MAX_PER_PLAYER,
  DRAWING_MAX_PER_SCENE,
  validDrawingShape,
  type ClientMessage,
  type Drawing,
} from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toDrawing, toScene } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

export type DrawingMessage = Extract<ClientMessage, { type: `drawing.${string}` }>;

export interface DrawingCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  activeSceneId: string | null;
  viewer: Viewer;
}

const deny = (): never => {
  throw new ActionError('Dafür fehlt dir die Berechtigung.');
};

/** Zeichnen: Spieler nur auf der aktiven Szene und nur sichtbar; löschen nur eigene. */
export function handleDrawing(ctx: DrawingCtx, msg: DrawingMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  const isGm = viewer.role === 'gm';
  const authorId = viewer.role === 'gm' ? 'gm' : viewer.playerId;

  switch (msg.type) {
    case 'drawing.create': {
      if (!isGm && (msg.gmOnly || msg.sceneId !== ctx.activeSceneId)) deny();
      if (!validDrawingShape(msg)) throw new ActionError('Ungültige Zeichnung.');
      if (!getOne(db, 'scenes', toScene, msg.sceneId, advId))
        throw new ActionError('Szene nicht gefunden.');
      const count = (sql: string, ...args: string[]) =>
        Number((db.prepare(sql).get(...args) as { n: number }).n);
      const sceneSql = 'SELECT COUNT(*) AS n FROM drawings WHERE scene_id = ?';
      if (count(sceneSql, msg.sceneId) >= DRAWING_MAX_PER_SCENE)
        throw new ActionError('Zu viele Zeichnungen auf dieser Karte. Bitte aufräumen.');
      if (
        !isGm &&
        count(`${sceneSql} AND author_id = ?`, msg.sceneId, authorId) >= DRAWING_MAX_PER_PLAYER
      )
        throw new ActionError('Du hast hier schon sehr viele Zeichnungen. Bitte alte wegradieren.');
      const id = newId();
      db.prepare(
        'INSERT INTO drawings (id, adventure_id, scene_id, author_id, kind, points, color, width, text, gm_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id,
        advId,
        msg.sceneId,
        authorId,
        msg.kind,
        JSON.stringify(msg.points),
        msg.color,
        msg.width,
        msg.kind === 'text' ? msg.text : '',
        msg.gmOnly ? 1 : 0,
      );
      rooms.broadcastEntity(advId, 'drawing', getOne(db, 'drawings', toDrawing, id, advId)!);
      return;
    }
    case 'drawing.delete': {
      const d = getOne(db, 'drawings', toDrawing, msg.id, advId);
      if (!d) throw new ActionError('Zeichnung nicht gefunden.');
      if (!isGm && d.authorId !== authorId) deny();
      db.prepare('DELETE FROM drawings WHERE id = ?').run(d.id);
      rooms.broadcastRemoveVisible(advId, 'drawing', d);
      return;
    }
    case 'drawing.clear': {
      if (!isGm) deny();
      const list = (
        db
          .prepare('SELECT * FROM drawings WHERE scene_id = ? AND adventure_id = ?')
          .all(msg.sceneId, advId) as Record<string, unknown>[]
      ).map(toDrawing);
      db.prepare('DELETE FROM drawings WHERE scene_id = ? AND adventure_id = ?').run(
        msg.sceneId,
        advId,
      );
      for (const d of list) rooms.broadcastRemoveVisible(advId, 'drawing', d as Drawing);
      return;
    }
  }
}
