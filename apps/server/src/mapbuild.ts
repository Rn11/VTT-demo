import sharp from 'sharp';
import {
  LIGHT_PRESETS,
  SCENE_LIGHTS_MAX,
  normalizeDoor,
  type Door,
  type SceneLight,
} from '@vtt/shared';
import {
  LAYOUT_CELL,
  layoutDoorSegments,
  layoutLights,
  layoutWalls,
  mapLayoutSchema,
  renderLayoutSvg,
  type MapLayout,
} from '@vtt/shared/mapgen';
import type { Db } from './db';
import { newId, tx } from './db';
import { storeAsset } from './assets';
import { getOne, toScene, type AssetRow } from './repo';
import { insertItems, prepareItems } from './mapItems';

/*
 * Map-Builder: Bauplan → Kartenbild (sharp), Wände, Türen und Lichter → neue oder bestehende Szene.
 * Der Bauplan bleibt an der Szene (Spalte `layout`), nur die SL kann ihn wieder laden.
 */

export interface BuiltScene {
  sceneId: string;
  asset: AssetRow;
  created: boolean;
  /** Neu angelegte Porträts der Monster und Begegnungen. */
  portraits: AssetRow[];
  encounterIds: string[];
}

/** Neue Szenen mit Inhalt oder Geheimtüren starten stockfinster, sonst läge das ganze Verlies offen. */
const CONTENT_DARKNESS = 1;

/** SVG → PNG (für storeAsset, das daraus WebP + Vorschaubild macht). */
export async function renderLayoutPng(layout: MapLayout): Promise<Buffer> {
  return sharp(Buffer.from(renderLayoutSvg(layout)), { limitInputPixels: false })
    .png()
    .toBuffer();
}

export function layoutDoors(layout: MapLayout): Door[] {
  return layoutDoorSegments(layout).map(([x1, y1, x2, y2], i) => {
    const { secret, locked, pickDc, forceDc, findDc } = layout.doors[i]!;
    return normalizeDoor({
      ...{ id: newId(), x1, y1, x2, y2, open: false, locked, pickDc, forceDc, findDc },
      ...(secret ? { kind: 'secret' } : {}),
    });
  });
}

/**
 * Lichter der Karte: von Hand gesetzte bleiben, die aus dem Baukasten entstehen neu. Steht im
 * Bauplan am selben Platz noch eine Fackel, behält sie Einstellungen und Ort (aus, verschoben).
 */
export function mergeLights(layout: MapLayout, before: readonly SceneLight[]): SceneLight[] {
  const manual = before.filter((l) => !l.built);
  const built = layoutLights(layout).map(({ kind, x, y }): SceneLight => {
    const known = before.find((l) => l.built?.x === x && l.built.y === y);
    return known ?? { ...LIGHT_PRESETS[kind], id: newId(), x, y, on: true, built: { x, y } };
  });
  return [...manual, ...built].slice(0, SCENE_LIGHTS_MAX);
}

/**
 * Szene aus Bauplan anlegen (`sceneId` fehlt) oder deren Karte, Wände, Türen und gebaute Lichter
 * ersetzen. Nebel, Figuren, Lichtstufe und Wetter einer bestehenden Szene bleiben. Fallen, Beute
 * und Begegnungen aus dem Bauplan kommen dazu und gehören danach der Szene, nicht mehr dem Bauplan.
 */
export async function buildScene(
  db: Db,
  dataDir: string,
  adventureId: string,
  input: { name: string; layout: MapLayout; sceneId?: string },
): Promise<BuiltScene> {
  const { items = [], ...layout } = mapLayoutSchema.parse(input.layout);
  // Vor dem Zeichnen prüfen: Ein Fehler soll kein verwaistes Kartenbild hinterlassen.
  const { portraits, content } = await prepareItems(db, dataDir, adventureId, items, input.sceneId);
  const asset = await storeAsset(db, dataDir, {
    adventureId,
    name: input.name,
    mime: 'image/png',
    buffer: await renderLayoutPng(layout),
  });
  const before = input.sceneId
    ? getOne(db, 'scenes', toScene, input.sceneId, adventureId)
    : undefined;
  // Tür am selben Platz behält ihre ID, sonst hinge ihr Hebel ins Leere.
  const doors = layoutDoors(layout).map((d) => {
    const known = before?.doors.find(
      (o) => o.x1 === d.x1 && o.y1 === d.y1 && o.x2 === d.x2 && o.y2 === d.y2,
    );
    return known ? { ...d, id: known.id } : d;
  });
  const cols = {
    lights: JSON.stringify(mergeLights(layout, before?.lights ?? [])),
    map_asset_id: asset.id,
    map_width: layout.w * LAYOUT_CELL,
    map_height: layout.h * LAYOUT_CELL,
    grid_size: LAYOUT_CELL,
    walls: JSON.stringify(layoutWalls(layout)),
    doors: JSON.stringify(doors),
    layout: JSON.stringify(layout),
  };
  // Szene und Inhalt zusammen oder gar nicht.
  return tx(db, () => {
    const sceneId = input.sceneId ?? newId();
    const done = (created: boolean): BuiltScene => ({
      ...{ sceneId, asset, created, portraits },
      encounterIds: insertItems(db, adventureId, sceneId, content),
    });
    if (input.sceneId) {
      db.prepare(
        `UPDATE scenes SET name = ?, map_asset_id = ?, map_width = ?, map_height = ?, grid_size = ?,
       grid_offset_x = 0, grid_offset_y = 0, grid_type = 'square', walls = ?, doors = ?, layout = ?,
       lights = ? WHERE id = ? AND adventure_id = ?`,
      ).run(
        input.name,
        cols.map_asset_id,
        cols.map_width,
        cols.map_height,
        cols.grid_size,
        cols.walls,
        cols.doors,
        cols.layout,
        cols.lights,
        input.sceneId,
        adventureId,
      );
      return done(false);
    }
    const max = db
      .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
      .get(adventureId) as { m: number };
    db.prepare(
      `INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size,
     grid_visible, sort, walls, doors, layout, lights, darkness)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
    ).run(
      sceneId,
      adventureId,
      input.name,
      cols.map_asset_id,
      cols.map_width,
      cols.map_height,
      cols.grid_size,
      Number(max.m) + 1,
      cols.walls,
      cols.doors,
      cols.layout,
      cols.lights,
      items.length > 0 || layout.doors.some((d) => d.secret) ? CONTENT_DARKNESS : 0,
    );
    return done(true);
  });
}

/** Gespeicherter Bauplan einer Szene (nur für die SL), oder null. */
export function sceneLayout(db: Db, adventureId: string, sceneId: string): MapLayout | null {
  const row = db
    .prepare('SELECT layout FROM scenes WHERE id = ? AND adventure_id = ?')
    .get(sceneId, adventureId) as { layout: string | null } | undefined;
  if (!row?.layout) return null;
  try {
    const parsed = mapLayoutSchema.safeParse(JSON.parse(row.layout));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
