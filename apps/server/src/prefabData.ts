import { z } from 'zod';
import {
  MAX_PREFABS,
  PREFAB_MAX_DRAWINGS,
  PREFAB_NAME_MAX,
  PROPS_MAX,
  SCENE_LIGHTS_MAX,
  REGIONS_MAX,
  TOKEN_GROUP_MAX,
  prefabPropSchema,
  prefabLightSchema,
  remapProps,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { exportCharacter, exportDrawing, exportRegion, exportToken } from './exportShapes';
import { parseJson } from './repo';

/*
 * Inhalt eines Bausteins (prefabs.ts) in der Datenbank und im Export. Alle Stellen in Feldern,
 * bezogen auf die Setzstelle: So passt er in Szenen mit anderer Rastergröße.
 */

const cells = z.number().finite().min(-20_000).max(20_000);

export const prefabDataSchema = z.object({
  box: z.object({ x: cells, y: cells, w: cells.min(0), h: cells.min(0) }),
  sheets: z.array(exportCharacter).max(TOKEN_GROUP_MAX),
  tokens: z
    .array(
      exportToken.extend({
        x: cells,
        y: cells,
        /** Nummer des Bogens in `sheets`; Figuren können sich einen teilen. */
        sheet: z.number().int().min(0).nullable(),
      }),
    )
    .max(TOKEN_GROUP_MAX),
  drawings: z.array(exportDrawing).max(PREFAB_MAX_DRAWINGS),
  /** `targetId` zeigt nur auf Regionen desselben Bausteins. */
  regions: z.array(exportRegion).max(REGIONS_MAX),
  /** Fehlt in Bausteinen aus älteren Fassungen. */
  props: z.array(prefabPropSchema).max(PROPS_MAX).default([]),
  lights: z.array(prefabLightSchema).max(SCENE_LIGHTS_MAX).default([]),
});
export type PrefabData = z.infer<typeof prefabDataSchema>;

const prefabExport = z.object({
  name: z.string().trim().min(1).max(PREFAB_NAME_MAX),
  data: prefabDataSchema,
});
export const prefabsExport = z.array(prefabExport).max(MAX_PREFABS).default([]);

export function insertPrefab(db: Db, advId: string, name: string, data: PrefabData): string {
  const id = newId();
  db.prepare('INSERT INTO prefabs (id, adventure_id, name, data) VALUES (?, ?, ?, ?)').run(
    id,
    advId,
    name,
    JSON.stringify(data),
  );
  return id;
}

/** Gespeicherter Inhalt (beim Speichern geprüft); null = gibt es nicht. */
export function loadPrefabData(db: Db, advId: string, id: string): PrefabData | null {
  const row = db
    .prepare('SELECT data FROM prefabs WHERE id = ? AND adventure_id = ?')
    .get(id, advId) as { data: string } | undefined;
  const data = row ? parseJson<PrefabData | null>(row.data, null) : null;
  return data && { ...data, props: data.props ?? [], lights: data.lights ?? [] };
}

export function exportPrefabs(db: Db, advId: string): z.infer<typeof prefabsExport> {
  const rows = db
    .prepare('SELECT name, data FROM prefabs WHERE adventure_id = ? ORDER BY rowid')
    .all(advId) as { name: string; data: string }[];
  return rows.map((r) => ({ name: r.name, data: JSON.parse(r.data) as PrefabData }));
}

/** Bausteine mit den neuen IDs der Bilder und Töne übernehmen. */
export function importPrefabs(
  db: Db,
  advId: string,
  list: z.infer<typeof prefabsExport>,
  remap: (old: string | null) => string | null,
  templateOf: (old: string) => string,
): void {
  for (const { name, data } of list)
    insertPrefab(db, advId, name, {
      ...data,
      sheets: data.sheets.map(({ portrait, ...sheet }) => {
        const c = { ...sheet, templateId: templateOf(sheet.templateId) };
        const own = remap(portrait ?? null);
        return own ? { ...c, portrait: own } : c;
      }),
      tokens: data.tokens.map((t) => ({ ...t, assetId: remap(t.assetId) })),
      regions: data.regions.map((r) => ({ ...r, soundId: remap(r.soundId) })),
      props: remapProps(data.props, remap),
    });
}
