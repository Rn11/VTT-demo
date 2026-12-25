import { daylightAt, normalizeCalendar, normalizeGameTime, type Daylight } from '@vtt/shared';
import type { Db } from './db';
import { getOne, parseJson, toScene } from './repo';
import type { ConditionCtx } from './conditions';

/**
 * Tageslicht (shared/daylight.ts): Szenen mit `daylight` bekommen ihre Dunkelheit aus Spielzeit und
 * Kalender. Sie steht danach ganz normal in `scenes.darkness`, Sicht und Regeln merken keinen
 * Unterschied. Dass eine Szene der Uhr folgt, erfahren Spieler nicht (visibility.ts).
 */

export function currentDaylight(db: Db, advId: string): Daylight {
  const row = db.prepare('SELECT game_time, calendar FROM adventures WHERE id = ?').get(advId) as
    { game_time: string; calendar: string } | undefined;
  const { seconds } = normalizeGameTime(parseJson<unknown>(row?.game_time, {}));
  const { calendar } = normalizeCalendar(parseJson<unknown>(row?.calendar, null));
  return daylightAt(seconds, calendar);
}

/** Dunkelheit der Außenszenen nachziehen (ohne zu verteilen); liefert die geänderten Szenen. */
export function settleDaylight(db: Db, advId: string): string[] {
  const { darkness } = currentDaylight(db, advId);
  const rows = db
    .prepare('SELECT id FROM scenes WHERE adventure_id = ? AND daylight = 1 AND darkness <> ?')
    .all(advId, darkness) as { id: string }[];
  const write = db.prepare('UPDATE scenes SET darkness = ? WHERE id = ?');
  for (const { id } of rows) write.run(darkness, id);
  return rows.map((r) => String(r.id));
}

/** Nach neuer Spielzeit oder geändertem Kalender: Außenszenen nachziehen und verteilen. */
export function followDaylight(ctx: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>): void {
  for (const id of settleDaylight(ctx.db, ctx.advId)) {
    const scene = getOne(ctx.db, 'scenes', toScene, id, ctx.advId);
    if (scene) ctx.rooms.broadcastEntity(ctx.advId, 'scene', scene);
  }
}
