import { withTableSpot, type ClientMessage, type TableView } from '@vtt/shared';
import { ActionError } from './actions';
import type { Db } from './db';
import { getOne, toScene } from './repo';
import type { Conn, Rooms } from './rooms';
import type { Viewer } from './visibility';

export type ScreenMessage = Extract<ClientMessage, { type: `screen.${string}` }>;

/**
 * Was ein Empfänger vom Tisch-Bildschirm erfährt: SL alles, Zuschauer nur den Ausschnitt der eigenen
 * Szene (andere Einträge verrieten vorbereitete Szenen), Spieler nichts (null).
 */
export function tableViewFor(
  viewer: Viewer,
  view: TableView,
  sceneId: string | null,
): TableView | null {
  if (viewer.role === 'gm') return view;
  if (!viewer.spectator) return null;
  const spot = sceneId ? view.spots[sceneId] : undefined;
  return { ...view, spots: sceneId && spot ? { [sceneId]: spot } : {} };
}

/** Rechte: `screen.frame` nur Zuschauer (checkPlayerRights), der Rest nur SL. */
export function handleScreen(
  ctx: { db: Db; rooms: Rooms; conn: Conn; view: TableView },
  msg: ScreenMessage,
): void {
  const { db, rooms, conn, view } = ctx;
  const advId = conn.adventureId;
  if (msg.type === 'screen.frame') {
    if (conn.viewer.role !== 'player') throw new ActionError('forbidden');
    // Fremde oder gerade verlassene Szene: Der Bildschirm meldet sich nach dem Wechsel neu.
    const here = msg.frame?.sceneId === rooms.sceneOfPlayer(advId, conn.viewer.playerId);
    rooms.setTableFrame(conn, here ? msg.frame : null);
    return;
  }
  if (msg.type === 'screen.spot' && !getOne(db, 'scenes', toScene, msg.sceneId, advId))
    throw new ActionError('notFound', { what: 'scene' });
  const next: TableView =
    msg.type === 'screen.spot'
      ? withTableSpot(view, msg.sceneId, msg.spot)
      : { ...view, turn: msg.turn ?? view.turn, hide: msg.hide ?? view.hide };
  db.prepare('UPDATE adventures SET table_view = ? WHERE id = ?').run(JSON.stringify(next), advId);
  rooms.broadcastTableView(advId, next, msg.type === 'screen.spot' ? msg.sceneId : undefined);
}
