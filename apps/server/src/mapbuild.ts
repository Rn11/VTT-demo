import sharp from 'sharp';
import type { Door } from '@vtt/shared';
import {
  LAYOUT_CELL,
  layoutDoorSegments,
  layoutWalls,
  mapLayoutSchema,
  renderLayoutSvg,
  type MapLayout,
} from '@vtt/shared/mapgen';
import type { Db } from './db';
import { newId } from './db';
import { storeAsset } from './assets';
import type { AssetRow } from './repo';

/*
 * Map-Builder: Bauplan → Kartenbild (sharp), Wände und Türen → neue oder bestehende Szene.
 * Der Bauplan bleibt an der Szene (Spalte `layout`), nur die SL kann ihn wieder laden.
 */

export interface BuiltScene {
  sceneId: string;
  asset: AssetRow;
  created: boolean;
}

/** SVG → PNG (für storeAsset, das daraus WebP + Vorschaubild macht). */
export async function renderLayoutPng(layout: MapLayout): Promise<Buffer> {
  return sharp(Buffer.from(renderLayoutSvg(layout)), { limitInputPixels: false })
    .png()
    .toBuffer();
}

function layoutDoors(layout: MapLayout): Door[] {
  return layoutDoorSegments(layout).map(([x1, y1, x2, y2]) => ({
    id: newId(),
    x1,
    y1,
    x2,
    y2,
    open: false,
  }));
}

/**
 * Szene aus Bauplan anlegen (`sceneId` fehlt) oder deren Karte, Wände und Türen ersetzen.
 * Nebel, Figuren, Licht und Wetter einer bestehenden Szene bleiben.
 */
export async function buildScene(
  db: Db,
  dataDir: string,
  adventureId: string,
  input: { name: string; layout: MapLayout; sceneId?: string },
): Promise<BuiltScene> {
  const layout = mapLayoutSchema.parse(input.layout);
  const asset = await storeAsset(db, dataDir, {
    adventureId,
    name: input.name,
    mime: 'image/png',
    buffer: await renderLayoutPng(layout),
  });
  const cols = {
    map_asset_id: asset.id,
    map_width: layout.w * LAYOUT_CELL,
    map_height: layout.h * LAYOUT_CELL,
    grid_size: LAYOUT_CELL,
    walls: JSON.stringify(layoutWalls(layout)),
    doors: JSON.stringify(layoutDoors(layout)),
    layout: JSON.stringify(layout),
  };
  if (input.sceneId) {
    db.prepare(
      `UPDATE scenes SET name = ?, map_asset_id = ?, map_width = ?, map_height = ?, grid_size = ?,
       grid_offset_x = 0, grid_offset_y = 0, grid_type = 'square', walls = ?, doors = ?, layout = ? WHERE id = ? AND adventure_id = ?`,
    ).run(
      input.name,
      cols.map_asset_id,
      cols.map_width,
      cols.map_height,
      cols.grid_size,
      cols.walls,
      cols.doors,
      cols.layout,
      input.sceneId,
      adventureId,
    );
    return { sceneId: input.sceneId, asset, created: false };
  }
  const sceneId = newId();
  const max = db
    .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
    .get(adventureId) as { m: number };
  db.prepare(
    `INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size,
     grid_visible, sort, walls, doors, layout) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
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
  );
  return { sceneId, asset, created: true };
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
