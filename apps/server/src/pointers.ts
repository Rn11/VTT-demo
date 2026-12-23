import type { ClientMessage, ServerMessage } from '@vtt/shared';
import type { Db } from './db';
import { getOne, toScene } from './repo';
import type { Conn, Rooms } from './rooms';
import { ActionError } from './actions';

export type PointerMessage = Extract<ClientMessage, { type: `map.${string}` }>;

/** Mindestabstand zwischen zwei Pings bzw. Lineal-Updates einer Verbindung (ms). */
const PING_INTERVAL = 400;
const RULER_INTERVAL = 50;
const POINTER_INTERVAL = 40;

const lastPing = new WeakMap<Conn, number>();
const lastRuler = new WeakMap<Conn, number>();
const lastPointer = new WeakMap<Conn, number>();

function tooSoon(map: WeakMap<Conn, number>, conn: Conn, interval: number): boolean {
  const now = Date.now();
  if (now - (map.get(conn) ?? 0) < interval) return true;
  map.set(conn, now);
  return false;
}

/**
 * Flüchtige Kartensignale. Spieler nur auf der aktiven Szene; Signale auf anderen Szenen
 * (SL bereitet vor) erreichen nur die Spielleitung.
 */
export function handlePointer(
  ctx: { db: Db; rooms: Rooms; conn: Conn; advId: string; activeSceneId: string | null },
  msg: PointerMessage,
): void {
  const { conn, rooms, advId } = ctx;
  const isGm = conn.viewer.role === 'gm';
  if (!isGm && msg.sceneId !== ctx.activeSceneId) {
    // Szene gewechselt, während der Zeigestock lief: kein Fehler, den der Spieler lesen müsste.
    if (msg.type === 'map.pointer') return;
    throw new ActionError('forbidden');
  }
  // Drosseln vor dem Datenbankzugriff; das Ende von Messen und Zeigen (null) nie verwerfen.
  if (msg.type === 'map.ping' && tooSoon(lastPing, conn, PING_INTERVAL)) return;
  if (msg.type === 'map.ruler' && msg.line && tooSoon(lastRuler, conn, RULER_INTERVAL)) return;
  if (msg.type === 'map.pointer' && msg.at && tooSoon(lastPointer, conn, POINTER_INTERVAL)) return;
  if (!getOne(ctx.db, 'scenes', toScene, msg.sceneId, advId))
    throw new ActionError('notFound', { what: 'scene' });
  const from = conn.viewer.role === 'gm' ? 'gm' : conn.viewer.playerId;
  let out: ServerMessage;
  if (msg.type === 'map.ping') {
    out = {
      type: 'ping',
      from,
      sceneId: msg.sceneId,
      x: msg.x,
      y: msg.y,
      focus: isGm && !!msg.focus,
      zoom: isGm && msg.focus ? (msg.zoom ?? null) : null,
    };
  } else if (msg.type === 'map.pointer') {
    out = { type: 'pointer', from, sceneId: msg.sceneId, at: msg.at };
  } else {
    out = { type: 'ruler', from, sceneId: msg.sceneId, line: msg.line };
  }
  const sceneOf = rooms.sceneResolver(advId);
  for (const c of rooms.connections(advId)) {
    if (msg.type !== 'map.ping' && c === conn) continue;
    // Gruppe aufgeteilt: nur Spieler auf derselben Szene sehen das Signal.
    if (c.viewer.role === 'gm' || sceneOf(c.viewer.playerId) === msg.sceneId) rooms.send(c, out);
  }
}
