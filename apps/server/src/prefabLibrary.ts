import fs from 'node:fs';
import {
  MAX_PREFABS,
  SHEET_TEMPLATES,
  animationFormat,
  isTemplateId,
  registerTemplates,
  templatesOf,
  type LibraryPrefab,
} from '@vtt/shared';
import { animationFile, assetPath, copyAssetFiles, insertAssetRow, publicAsset } from './assets';
import { ActionError } from './actions';
import { dataDirOf, tx, type Db } from './db';
import { insertPrefab, loadPrefabData, prefabAssets, relinkPrefab } from './prefabData';
import { assetRowsOf } from './exporter';
import { getAssetRow, getOne, toPrefab, type AssetRow } from './repo';
import type { Rooms } from './rooms';
import { adoptTemplate, publishTemplates } from './sheetTemplates';

/** Bausteine aus anderen Abenteuern derselben Spielleitung ansehen und als Kopie übernehmen. */

const LIBRARY_LIMIT = 500;

export function listLibraryPrefabs(db: Db, gmId: string, advId: string): LibraryPrefab[] {
  const rows = db
    .prepare(
      `SELECT prefabs.*, adventures.name AS adventure_name FROM prefabs
       JOIN adventures ON adventures.id = prefabs.adventure_id
       WHERE adventures.gm_id = ? AND prefabs.adventure_id != ?
       ORDER BY adventures.name, prefabs.name
       LIMIT ${LIBRARY_LIMIT}`,
    )
    .all(gmId, advId) as Record<string, unknown>[];
  return rows.map((r) => ({
    ...toPrefab(r),
    adventureId: String(r.adventure_id),
    adventureName: String(r.adventure_name),
  }));
}

/** Gleiche Datei samt bewegter Fassung? Übernommenes ist Byte für Byte kopiert. */
async function sameFile(dataDir: string, a: AssetRow, b: AssetRow): Promise<boolean> {
  const alike =
    a.kind === b.kind &&
    a.name === b.name &&
    a.width === b.width &&
    a.height === b.height &&
    animationFormat(a.id) === animationFormat(b.id);
  if (!alike) return false;
  const equal = async (x: string | null, y: string | null): Promise<boolean> => {
    if (!x || !y) return x === y;
    const files = [assetPath(dataDir, x), assetPath(dataDir, y)] as const;
    if (!files.every((f) => fs.existsSync(f))) return false;
    const [p, q] = await Promise.all(files.map((f) => fs.promises.readFile(f)));
    return p!.equals(q!);
  };
  return (await equal(a.file, b.file)) && equal(animationFile(a), animationFile(b));
}

interface Files {
  /** Alte → neue Datei-ID. */
  ids: Map<string, string>;
  /** Neu kopiert, noch ohne Datenbank. */
  added: AssetRow[];
}

/** Dateien bereitstellen; was das Abenteuer schon hat, wird wiederverwendet. */
async function bringFiles(
  ctx: TakeCtx,
  sourceId: string,
  assetIds: readonly string[],
  files: Files,
): Promise<void> {
  const dataDir = dataDirOf(ctx.db);
  const own = assetRowsOf(ctx.db, ctx.advId);
  for (const id of assetIds) {
    const src = getAssetRow(ctx.db, id);
    // Gelöschte Dateien fehlen im neuen Abenteuer wie im alten.
    if (src?.adventureId !== sourceId || !fs.existsSync(assetPath(dataDir, src.file))) continue;
    let known: AssetRow | undefined;
    for (const row of own) if (!known && (await sameFile(dataDir, src, row))) known = row;
    if (!known) files.added.push((known = await copyAssetFiles(dataDir, src, ctx.advId)));
    files.ids.set(id, known.id);
  }
}

function dropFiles(db: Db, rows: readonly AssetRow[]): void {
  for (const row of rows)
    for (const rel of [row.file, row.thumb, animationFile(row)])
      if (rel) fs.rmSync(assetPath(dataDirOf(db), rel), { force: true });
}

interface TakeCtx {
  db: Db;
  rooms: Rooms;
  /** Abenteuer, in das der Baustein kommt. */
  advId: string;
}

function checkRoom({ db, advId }: TakeCtx): void {
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM prefabs WHERE adventure_id = ?')
    .get(advId) as { n: number };
  if (Number(n) >= MAX_PREFABS) throw new ActionError('tooManyPrefabs');
}

/**
 * Baustein mit Bildern, Tönen und eigenen Bogen-Vorlagen übernehmen. Verknüpfte Handouts bleiben im
 * alten Abenteuer. `recheck` läuft nach dem Kopieren der Dateien: Zugang oder Abenteuer können
 * inzwischen weg sein.
 */
export async function takePrefab(
  ctx: TakeCtx,
  source: { id: string; adventureId: string },
  recheck: () => void,
): Promise<string> {
  const { db, rooms, advId } = ctx;
  const prefab = getOne(db, 'prefabs', toPrefab, source.id, source.adventureId);
  const data = loadPrefabData(db, source.adventureId, source.id);
  if (!prefab || !data) throw new ActionError('notFound', { what: 'prefab' });
  checkRoom(ctx);
  const layouts = templatesOf(source.adventureId);
  const files: Files = { ids: new Map(), added: [] };
  let before: ReturnType<typeof templatesOf> | null = null;
  let newTemplates = false;
  let id: string;
  try {
    await bringFiles(ctx, source.adventureId, prefabAssets(data), files);
    recheck();
    checkRoom(ctx);
    before = templatesOf(advId);
    id = tx(db, () => {
      for (const row of files.added) insertAssetRow(db, row);
      const templateIds = new Map<string, string>();
      for (const old of new Set(data.sheets.map((c) => c.templateId))) {
        const layout = isTemplateId(old) ? undefined : layouts.find((t) => t.id === old);
        if (!layout) continue;
        const { name, sections } = layout;
        const own = adoptTemplate(db, advId, { name, sections });
        registerTemplates(advId, own.list);
        newTemplates ||= own.added;
        templateIds.set(old, own.id);
      }
      return insertPrefab(
        db,
        advId,
        prefab.name,
        relinkPrefab(data, {
          remap: (old) => (old && files.ids.get(old)) || null,
          templateOf: (old) =>
            isTemplateId(old) ? old : (templateIds.get(old) ?? SHEET_TEMPLATES[0]!.id),
          handoutOf: () => null,
        }),
      );
    });
  } catch (err) {
    if (before) registerTemplates(advId, before);
    dropFiles(db, files.added);
    throw err;
  }
  for (const row of files.added) rooms.broadcastCreated(advId, 'asset', publicAsset(row));
  if (newTemplates) publishTemplates(rooms, advId, templatesOf(advId));
  rooms.broadcastCreated(advId, 'prefab', getOne(db, 'prefabs', toPrefab, id, advId)!);
  return id;
}
