import {
  layoutZones,
  zoneNear,
  zoneSpot,
  type ClientMessage,
  type Scene,
  type SceneZone,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { newId, tx, type Db } from './db';
import { forgetMoves } from './moveHistory';
import { getOne, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import { sceneTokens } from './visibility';

/**
 * Szene ohne Karte (shared/zones.ts): Der Server hält jede Figur genau an der Stelle ihrer Gruppe.
 */

interface DbCtx {
  db: Db;
  advId: string;
}
type Store = DbCtx & { rooms: Rooms };
type Point = { x: number; y: number };

const put = (db: Db, id: string, to: Point): void => {
  db.prepare('UPDATE tokens SET x = ?, y = ? WHERE id = ?').run(to.x, to.y, id);
};

const isAt = (t: Point, p: Point): boolean => t.x === p.x && t.y === p.y;

/**
 * Stelle der Gruppe, die dem Punkt am nächsten liegt; ohne Gruppen null. Spieler treffen nur
 * Gruppen, die sie kennen: Eine verborgene verrät sich weder durch Erfolg noch durch einen Fehler.
 */
export function zoneLanding(scene: Scene, at: Point, isGm: boolean): Point | null {
  if (!scene.zones) return null;
  const zone = zoneNear(isGm ? scene.zones : scene.zones.filter((z) => !z.hidden), at.x);
  if (!zone) throw new ActionError('notFound', { what: 'zone' });
  return zoneSpot(zone);
}

const anchor = ({ id, at }: SceneZone) => [id, at];

/** Nächste Gruppe, die es nach der Änderung noch gibt: erst davor, dann danach. */
function heir(old: readonly SceneZone[], next: readonly SceneZone[], from: SceneZone): SceneZone {
  const at = old.indexOf(from);
  const order = [from, ...old.slice(0, at).reverse(), ...old.slice(at + 1)];
  for (const { id } of order) {
    const kept = next.find((z) => z.id === id);
    if (kept) return kept;
  }
  return next[0]!;
}

/**
 * Figuren ziehen mit ihrer Gruppe um (vor dem Verteilen aufrufen). Wer in einer verborgenen Gruppe
 * stand, die es nicht mehr gibt, bleibt den Spielern als versteckte Figur verborgen.
 */
export function followZones(
  { db, advId }: DbCtx,
  old: Scene,
  next: Scene,
  skip: ReadonlySet<string> = new Set(),
): Token[] {
  if (!old.zones || !next.zones) return [];
  const moved: Token[] = [];
  const same = JSON.stringify(old.zones.map(anchor)) === JSON.stringify(next.zones.map(anchor));
  for (const t of sceneTokens(db, advId, next)) {
    // Gemerkte Wege gelten für die alten Stellen: Zurücknehmen führte in eine falsche Gruppe.
    if (!same) forgetMoves(advId, t.id);
    const from = skip.has(t.id) ? undefined : zoneNear(old.zones, t.x);
    if (!from) continue;
    const zone = heir(old.zones, next.zones, from);
    const veil = !!from.hidden && zone.id !== from.id && !t.ownerPlayerId && !t.hidden;
    const spot = zoneSpot(zone);
    if (isAt(t, spot) && !veil) continue;
    put(db, t.id, spot);
    if (veil) db.prepare('UPDATE tokens SET hidden = 1 WHERE id = ?').run(t.id);
    moved.push({ ...t, ...spot, hidden: t.hidden || veil });
  }
  return moved;
}

/** Gruppen einer Szene speichern (SL). */
export function saveZones(ctx: Store, msg: Extract<ClientMessage, { type: 'zones.save' }>): void {
  const { db, rooms, advId } = ctx;
  const read = () => getOne(db, 'scenes', toScene, msg.sceneId, advId);
  const old = read();
  if (!old) throw new ActionError('notFound', { what: 'scene' });
  if (!old.zones) throw new ActionError('needsZones');
  const known = new Set(old.zones.map((z) => z.id));
  const input = msg.zones.map(({ id, ...z }) => (id && known.has(id) ? { ...z, id } : z));
  const zones = layoutZones(input, newId);
  // Erst alles speichern, dann verteilen: Dazwischen stünde jemand sichtbar in der falschen Gruppe.
  const moved = tx(db, () => {
    db.prepare('UPDATE scenes SET zones = ? WHERE id = ?').run(JSON.stringify(zones), old.id);
    return followZones(ctx, old, read()!);
  });
  rooms.broadcastEntity(advId, 'scene', read()!);
  for (const t of moved) rooms.broadcastEntity(advId, 'token', t);
}

/**
 * Nach jeder Aktion: Wer neben der Stelle seiner Gruppe steht (gestoßen, neu gesetzt, eingefügt,
 * über eine Treppe gekommen), rückt dorthin.
 */
export function settleZones({ db, rooms, advId }: Store): void {
  const rows = db
    .prepare('SELECT * FROM scenes WHERE adventure_id = ? AND zones IS NOT NULL')
    .all(advId) as Record<string, unknown>[];
  for (const scene of rows.map(toScene)) {
    if (!scene.zones) continue;
    for (const { id, x, y } of sceneTokens(db, advId, scene)) {
      const zone = zoneNear(scene.zones, x);
      if (!zone || isAt({ x, y }, zoneSpot(zone))) continue;
      put(db, id, zoneSpot(zone));
      const t = getOne(db, 'tokens', toToken, id, advId);
      if (t) rooms.broadcastEntity(advId, 'token', t);
    }
  }
}
