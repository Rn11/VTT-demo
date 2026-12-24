import type { Door, GridPlacement, SceneLight, Wall } from '@vtt/shared';
import type { Db } from './db';

/** Neue Szene aus einem Kartenbild; was fehlt, bekommt die Vorgabe der Datenbank bzw. ist leer. */
export interface NewMapScene extends Partial<GridPlacement> {
  id: string;
  name: string;
  assetId: string;
  width: number;
  height: number;
  walls?: Wall[];
  doors?: Door[];
  lights?: SceneLight[];
  darkness?: number;
}

/** Feldgröße ohne Angabe (wie das Schema). */
const DEFAULT_GRID = 70;

/** Szene ans Ende der Liste setzen. Sie wird nicht aktiv: Spieler sehen sie erst auf Knopfdruck. */
export function insertMapScene(db: Db, adventureId: string, s: NewMapScene): void {
  const max = db
    .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
    .get(adventureId) as { m: number };
  db.prepare(
    `INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size,
     grid_offset_x, grid_offset_y, grid_visible, sort, walls, doors, darkness, lights)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
  ).run(
    s.id,
    adventureId,
    s.name,
    s.assetId,
    s.width,
    s.height,
    s.gridSize ?? DEFAULT_GRID,
    s.gridOffsetX ?? 0,
    s.gridOffsetY ?? 0,
    Number(max.m) + 1,
    JSON.stringify(s.walls ?? []),
    JSON.stringify(s.doors ?? []),
    s.darkness ?? 0,
    JSON.stringify(s.lights ?? []),
  );
}
