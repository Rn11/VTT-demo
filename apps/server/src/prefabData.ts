import { z } from 'zod';
import {
  mapLookImages,
  LOOT_MAX,
  MAX_DOORS,
  MAX_PREFABS,
  MAX_WALLS,
  PINS_MAX,
  PREFAB_MAX_DRAWINGS,
  PREFAB_NAME_MAX,
  PROPS_MAX,
  SCENE_LIGHTS_MAX,
  REGIONS_MAX,
  TOKEN_GROUP_MAX,
  imageIds,
  mapImages,
  pinSchema,
  prefabPropSchema,
  prefabLightSchema,
  remapProps,
} from '@vtt/shared';
import { newId, type Db } from './db';
import {
  exportCharacter,
  exportDoor,
  exportDrawing,
  exportLoot,
  exportRegion,
  exportToken,
  exportWall,
} from './exportShapes';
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
        /** Nummer der Figur in `tokens`, die diese trägt. */
        carrier: z.number().int().min(0).optional(),
      }),
    )
    .max(TOKEN_GROUP_MAX),
  drawings: z.array(exportDrawing).max(PREFAB_MAX_DRAWINGS),
  /** `targetId` zeigt nur auf Regionen desselben Bausteins. */
  regions: z.array(exportRegion).max(REGIONS_MAX),
  /** Fehlt in Bausteinen aus älteren Fassungen. */
  props: z.array(prefabPropSchema).max(PROPS_MAX).default([]),
  lights: z.array(prefabLightSchema).max(SCENE_LIGHTS_MAX).default([]),
  walls: z.array(exportWall).max(MAX_WALLS).default([]),
  doors: z
    .array(exportDoor.extend({ id: z.string().min(1).max(64) }))
    .max(MAX_DOORS)
    .default([]),
  /** `handoutId` gilt nur im eigenen Abenteuer. */
  pins: z.array(pinSchema).max(PINS_MAX).default([]),
  loot: z.array(exportLoot).max(LOOT_MAX).default([]),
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

/** Bausteine aus älteren Fassungen kennen nicht alle Teile. */
const complete = (data: PrefabData): PrefabData => ({
  ...{ props: [], lights: [], walls: [], doors: [], pins: [], loot: [] },
  ...data,
});

/** Gespeicherter Inhalt (beim Speichern geprüft); null = gibt es nicht. */
export function loadPrefabData(db: Db, advId: string, id: string): PrefabData | null {
  const row = db
    .prepare('SELECT data FROM prefabs WHERE id = ? AND adventure_id = ?')
    .get(id, advId) as { data: string } | undefined;
  const data = row ? parseJson<PrefabData | null>(row.data, null) : null;
  return data && complete(data);
}

export function exportPrefabs(db: Db, advId: string): z.infer<typeof prefabsExport> {
  const rows = db
    .prepare('SELECT name, data FROM prefabs WHERE adventure_id = ? ORDER BY rowid')
    .all(advId) as { name: string; data: string }[];
  return rows.map((r) => ({ name: r.name, data: complete(JSON.parse(r.data) as PrefabData) }));
}

/** Übersetzt, worauf ein Baustein verweist, in das Abenteuer, in das er kommt. */
export interface PrefabLinks {
  /** Bilder und Töne. */
  remap(old: string | null): string | null;
  templateOf(old: string): string;
  handoutOf(old: string | null): string | null;
}

export function relinkPrefab(data: PrefabData, links: PrefabLinks): PrefabData {
  const { remap, templateOf, handoutOf } = links;
  return {
    ...data,
    sheets: data.sheets.map(({ portrait, ...sheet }) => {
      const c = { ...sheet, templateId: templateOf(sheet.templateId) };
      const own = remap(portrait ?? null);
      return own ? { ...c, portrait: own } : c;
    }),
    tokens: data.tokens.map((t) => ({
      ...t,
      assetId: remap(t.assetId),
      ...(t.looks ? { looks: mapLookImages(t.looks, remap) } : {}),
    })),
    regions: data.regions.map((r) => ({ ...r, soundId: remap(r.soundId) })),
    props: remapProps(data.props, remap),
    pins: data.pins.map((p) => ({
      ...p,
      text: mapImages(p.text, remap),
      handoutId: handoutOf(p.handoutId),
    })),
  };
}

/** Bilder und Töne, die der Baustein braucht. */
export function prefabAssets(data: PrefabData): string[] {
  const ids = [
    ...data.sheets.map((c) => c.portrait),
    ...data.tokens.flatMap((t) => [
      t.assetId,
      t.looks?.base?.assetId,
      ...(t.looks?.list.map((l) => l.assetId) ?? []),
    ]),
    ...data.regions.map((r) => r.soundId),
    ...data.props.flatMap((p) => [p.assetId, p.altId]),
    ...data.pins.flatMap((p) => imageIds(p.text)),
  ];
  return [...new Set(ids.filter((id) => typeof id === 'string'))];
}

export function importPrefabs(
  db: Db,
  advId: string,
  list: z.infer<typeof prefabsExport>,
  links: PrefabLinks,
): void {
  for (const { name, data } of list) insertPrefab(db, advId, name, relinkPrefab(data, links));
}
