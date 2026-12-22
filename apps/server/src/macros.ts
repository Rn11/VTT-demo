import {
  isGmMacro,
  normalizeMacros,
  type ClientMessage,
  type Macro,
  type MacroBar,
} from '@vtt/shared';
import type { Db } from './db';
import { parseJson } from './repo';
import { viewerKey, type Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

/**
 * Makroleiste (shared/macros.ts): je Person eine Zeile in `macro_bars`. Nur die Person selbst
 * bekommt sie (alle ihre Fenster); ausgelöst wird über die normalen, geprüften Aktionen.
 */

export type MacroMessage = Extract<ClientMessage, { type: `macro.${string}` }>;

export interface MacroCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/** Leiste zum Schlüssel aus `viewerKey` (`gm` bzw. Spieler-ID). */
export function barFor(db: Db, advId: string, key: string): MacroBar {
  const row = db
    .prepare('SELECT slots FROM macro_bars WHERE adventure_id = ? AND viewer = ?')
    .get(advId, key) as { slots: string } | undefined;
  return normalizeMacros(parseJson<unknown>(row?.slots, []));
}

export const loadMacros = (db: Db, advId: string, viewer: Viewer): MacroBar =>
  barFor(db, advId, viewerKey(viewer));

/** Leiste eines entfernten Spielers löschen. */
export function deleteMacros(db: Db, advId: string, playerId: string): void {
  db.prepare('DELETE FROM macro_bars WHERE adventure_id = ? AND viewer = ?').run(advId, playerId);
}

function nextBar(bar: MacroBar, msg: MacroMessage): MacroBar {
  const at = (i: number): Macro | null => bar[i] ?? null;
  if (msg.type === 'macro.set') return bar.map((m, i) => (i === msg.slot ? msg.macro : m));
  return bar.map((m, i) => (i === msg.from ? at(msg.to) : i === msg.to ? at(msg.from) : m));
}

export function handleMacro(ctx: MacroCtx, msg: MacroMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (msg.type === 'macro.set' && msg.macro && viewer.role !== 'gm' && isGmMacro(msg.macro))
    throw new ActionError('forbidden');
  const bar = nextBar(loadMacros(db, advId, viewer), msg);
  db.prepare(
    'INSERT INTO macro_bars (adventure_id, viewer, slots) VALUES (?, ?, ?) ON CONFLICT(adventure_id, viewer) DO UPDATE SET slots = excluded.slots',
  ).run(advId, viewerKey(viewer), JSON.stringify(bar));
  rooms.sendMacros(advId, viewer, bar);
}
