import type { Pin, Scene } from '@vtt/shared';
import type { Db } from './db';
import { getOne, toHandout, toScene } from './repo';
import type { Rooms } from './rooms';

/** Verknüpfung Kartennotiz → Handout: nie auf ein gelöschtes Handout zeigen lassen. */

export function handoutExists(db: Db, advId: string, id: string): boolean {
  return getOne(db, 'handouts', toHandout, id, advId) !== null;
}

function writePins(db: Db, sceneId: string, pins: readonly Pin[]): void {
  db.prepare('UPDATE scenes SET pins = ? WHERE id = ?').run(JSON.stringify(pins), sceneId);
}

/** Verweise auf inzwischen gelöschte Handouts aus einer Szene entfernen (nach Rückgängig). */
export function cleanPinHandouts(db: Db, advId: string, sceneId: string): void {
  const s = getOne(db, 'scenes', toScene, sceneId, advId);
  const isDead = (p: Pin) => p.handoutId !== null && !handoutExists(db, advId, p.handoutId);
  if (!s?.pins.some(isDead)) return;
  writePins(
    db,
    sceneId,
    s.pins.map((p) => (isDead(p) ? { ...p, handoutId: null } : p)),
  );
}

/** Handout gelöscht: Verknüpfungen in allen Szenen lösen und die Szenen neu verteilen. */
export function unlinkHandout(db: Db, rooms: Rooms, advId: string, handoutId: string): void {
  const rows = db.prepare('SELECT * FROM scenes WHERE adventure_id = ?').all(advId) as Record<
    string,
    unknown
  >[];
  for (const s of rows.map(toScene) as Scene[]) {
    if (!s.pins.some((p) => p.handoutId === handoutId)) continue;
    const pins = s.pins.map((p) => (p.handoutId === handoutId ? { ...p, handoutId: null } : p));
    writePins(db, s.id, pins);
    rooms.broadcastEntity(advId, 'scene', { ...s, pins });
  }
}
