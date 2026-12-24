import {
  MAX_PREFABS,
  SHEET_TEMPLATES,
  isTemplateId,
  registerTemplates,
  templatesOf,
  type LibraryPrefab,
} from '@vtt/shared';
import { insertAssetRow, publicAsset } from './assets';
import { ActionError } from './actions';
import { adventureFiles, bringFiles, dropFiles, type Files } from './bringFiles';
import { tx, type Db } from './db';
import { insertPrefab, loadPrefabData, prefabAssets, relinkPrefab } from './prefabData';
import { getOne, toPrefab } from './repo';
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
    const from = adventureFiles(db, new Set([source.adventureId]));
    await bringFiles(db, advId, from, prefabAssets(data), files);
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
