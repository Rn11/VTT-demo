import fs from 'node:fs';
import path from 'node:path';
import { retag, type CleanupResult, type RetagResult, type StorageReport } from '@vtt/shared';
import { deleteAsset, publicAsset, uploadsDir } from './assets';
import { dataDirOf, tx, type Db } from './db';
import { assetRowsOf } from './exporter';
import type { Rooms } from './rooms';

export interface StorageCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

/** Byte je Datei-ID: Original, Vorschau, bewegte Fassung und Seitenbilder heißen alle `<id>.…`. */
async function sizesOnDisk(dataDir: string, advId: string): Promise<Map<string, number>> {
  const dir = path.join(uploadsDir(dataDir), advId);
  const sizes = new Map<string, number>();
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch (err) {
    // Noch nie etwas hochgeladen.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return sizes;
    throw err;
  }
  for (const name of names) {
    // Zwischen Auflisten und Messen gelöscht: zählt nicht.
    const stat = await fs.promises.stat(path.join(dir, name)).catch(() => null);
    if (!stat?.isFile()) continue;
    const id = name.split('.')[0]!;
    sizes.set(id, (sizes.get(id) ?? 0) + stat.size);
  }
  return sizes;
}

const sum = (sizes: Map<string, number>) => [...sizes.values()].reduce((a, b) => a + b, 0);

export const adventureSize = async (dataDir: string, advId: string): Promise<number> =>
  sum(await sizesOnDisk(dataDir, advId));

/** Datei-IDs sind base64url mit Anhang wie `~webm`; kürzere Wörter können keine sein. */
const ID_LIKE = /[\w~-]{16,}/g;

/**
 * Tabellen, deren Zeilen zu einem Abenteuer gehören (aus dem Schema, damit neue nie fehlen). Ohne
 * Notizen der Spieler: „In Gebrauch“ verriete der SL sonst, dass es private gibt.
 */
const adventureTables = (db: Db): string[] =>
  (
    db
      .prepare(
        `SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c
         WHERE m.type = 'table' AND c.name = 'adventure_id' AND m.name NOT IN ('assets', 'player_notes')`,
      )
      .all() as { name: string }[]
  ).map((r) => r.name);

/**
 * Dateien, die irgendwo im Abenteuer vorkommen. Bewusst großzügig: Statt einzelner Spalten zählt
 * jede Erwähnung in jeder Zeile, auch in Vorlagen, Klangbrett, Makros und Protokoll.
 */
export function usedAssets({ db, rooms, advId }: StorageCtx, ids: Iterable<string>): Set<string> {
  const known = new Set(ids);
  const used = new Set<string>();
  const scan = (row: unknown) => {
    for (const value of Object.values(row as Record<string, unknown>))
      if (typeof value === 'string')
        for (const [word] of value.matchAll(ID_LIKE)) if (known.has(word)) used.add(word);
  };
  for (const row of db.prepare('SELECT * FROM adventures WHERE id = ?').iterate(advId)) scan(row);
  for (const table of adventureTables(db))
    for (const row of db.prepare(`SELECT * FROM "${table}" WHERE adventure_id = ?`).iterate(advId))
      scan(row);
  const shown = rooms.stage(advId)?.assetId;
  if (shown && known.has(shown)) used.add(shown);
  return used;
}

export async function storageReport(ctx: StorageCtx): Promise<StorageReport> {
  const sizes = await sizesOnDisk(dataDirOf(ctx.db), ctx.advId);
  const rows = assetRowsOf(ctx.db, ctx.advId);
  const used = usedAssets(
    ctx,
    rows.map((r) => r.id),
  );
  return {
    total: sum(sizes),
    files: rows.map(({ id }) => ({ id, size: sizes.get(id) ?? 0, used: used.has(id) })),
  };
}

/** Löscht von den gewünschten Dateien nur die, die auch jetzt noch nirgends eingesetzt sind. */
export async function cleanupAssets(ctx: StorageCtx, ids: string[]): Promise<CleanupResult> {
  const { db, rooms, advId } = ctx;
  const dataDir = dataDirOf(db);
  const sizes = await sizesOnDisk(dataDir, advId);
  // Ab hier ohne Unterbrechung: Niemand kann eine Datei zwischen Prüfen und Löschen einsetzen.
  const wanted = new Set(ids);
  const rows = assetRowsOf(db, advId).filter((r) => wanted.has(r.id));
  const used = usedAssets(
    ctx,
    rows.map((r) => r.id),
  );
  const free = rows.filter((r) => !used.has(r.id));
  for (const row of free) {
    deleteAsset(db, dataDir, row);
    rooms.broadcastRemoveVisible(advId, 'asset', publicAsset(row));
  }
  return {
    deleted: free.length,
    freed: free.reduce((n, r) => n + (sizes.get(r.id) ?? 0), 0),
  };
}

/** Schlagworte mehrerer Dateien ändern; fremde und verschwundene Dateien zählen nicht. */
export function retagAssets(
  { db, rooms, advId }: StorageCtx,
  { ids, add, remove }: { ids: readonly string[]; add: string[]; remove: string[] },
): RetagResult {
  const result = { changed: 0, full: 0 };
  const chosen = new Set(ids);
  const changed = assetRowsOf(db, advId).flatMap((row) => {
    if (!chosen.has(row.id)) return [];
    const { tags, full } = retag(row.tags, { add, remove });
    if (full) result.full += 1;
    return JSON.stringify(tags) === JSON.stringify(row.tags) ? [] : [{ ...row, tags }];
  });
  tx(db, () => {
    const save = db.prepare('UPDATE assets SET tags = ? WHERE id = ?');
    for (const row of changed) save.run(JSON.stringify(row.tags), row.id);
  });
  // Nur an Empfänger, die Dateien sehen (wie beim Umbenennen).
  for (const row of changed) rooms.broadcastCreated(advId, 'asset', publicAsset(row));
  return { ...result, changed: changed.length };
}
