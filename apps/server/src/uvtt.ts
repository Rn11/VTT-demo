import { z } from 'zod';
import {
  CodedError,
  LIGHT_MAX,
  MAX_DOORS,
  MAX_WALLS,
  MIN_DOOR_LENGTH,
  type Door,
  type Wall,
} from '@vtt/shared';
import type { Db } from './db';
import { newId, tx } from './db';
import { deleteAsset, storeAsset } from './assets';
import type { AssetRow } from './repo';

/*
 * Universal VTT Format (.dd2vtt aus Dungeondraft, .uvtt aus Dungeon Alchemist u. a.):
 * JSON mit Kartenbild (Base64), Raster, Sichtlinien (Wände), Portalen (Türen) und Lichtern.
 * Koordinaten in Rasterfeldern ab `map_origin`. Lichter werden gesperrte Lichtfiguren ohne Besitzer
 * (das Sichtsystem kennt nur Figurenlicht; so sehen Spieler sie wie jede andere Lichtquelle).
 */

export class UvttError extends CodedError {}

/** Höchstens so viele Lichter je Import (jedes wird eine Figur). */
export const MAX_UVTT_LIGHTS = 200;
/** Lichtfiguren sind ein halbes Feld groß. */
const LIGHT_TOKEN_SIZE = 0.5;
/** Ecken eines Wandzugs fallen weg, wenn sie weniger als so viele Kartenpixel von der Geraden abweichen. */
const COLLINEAR_TOLERANCE = 0.5;
const MAX_GRID_PX = 1000;
/** Größte Koordinate in Kartenpixeln (wie Wände/Türen im Protokoll). */
const COORD_MAX = 100_000;
const MAX_MAP_CELLS = 2000;
/** Grenzen für Wandzüge vor dem Zusammenfassen (Speicher; danach gilt MAX_WALLS). */
const MAX_LINES = 20_000;
const MAX_LINE_POINTS = 5_000;
const MAX_TOTAL_POINTS = 100_000;

const num = z.number().finite();
const point = z.object({ x: num, y: num });
const uvttSchema = z.object({
  resolution: z.object({
    map_origin: point.optional(),
    map_size: point.refine(
      (p) => p.x > 0 && p.y > 0 && p.x <= MAX_MAP_CELLS && p.y <= MAX_MAP_CELLS,
    ),
    pixels_per_grid: z.number().int().min(8).max(MAX_GRID_PX),
  }),
  line_of_sight: z.array(z.array(point).max(MAX_LINE_POINTS)).max(MAX_LINES).optional(),
  objects_line_of_sight: z.array(z.array(point).max(MAX_LINE_POINTS)).max(MAX_LINES).optional(),
  portals: z
    .array(
      z.object({
        bounds: z.array(point).min(2),
        closed: z.boolean().optional(),
      }),
    )
    .max(10_000)
    .optional(),
  lights: z
    .array(
      z.object({
        position: point,
        range: num.min(0),
        color: z.string().max(16).optional(),
      }),
    )
    .max(10_000)
    .optional(),
  environment: z
    .object({ ambient_light: z.string().max(16).optional() })
    .partial()
    .optional(),
  image: z.string().min(16),
});

export interface UvttLight {
  x: number;
  y: number;
  /** Helles Licht in Feldern wie `Token.light` (dämmriges reicht doppelt so weit). */
  light: number;
  color: string;
}

export interface UvttMap {
  image: Buffer;
  width: number;
  height: number;
  gridSize: number;
  walls: Wall[];
  doors: Door[];
  lights: UvttLight[];
  /** Szenen-Dunkelheit aus dem Umgebungslicht (weiß = 0). */
  darkness: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Abstand von b zur Geraden a–c (Kartenpixel). */
function offLine(a: number[], b: number[], c: number[]): number {
  const dx = c[0]! - a[0]!;
  const dy = c[1]! - a[1]!;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  const ahead = (b[0]! - a[0]!) * dx + (b[1]! - a[1]!) * dy;
  if (ahead < 0 || ahead > len * len) return Infinity; // b liegt nicht zwischen a und c
  return Math.abs(dx * (b[1]! - a[1]!) - dy * (b[0]! - a[0]!)) / len;
}

/** Wandzug → Strecken; Ecken auf einer Geraden fallen weg (Dungeondraft liefert viele davon). */
export function polylineWalls(points: readonly [number, number][]): Wall[] {
  const kept: [number, number][] = [];
  for (const p of points) {
    const last = kept[kept.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    const prev = kept[kept.length - 2];
    if (prev && last && offLine(prev, last, p) < COLLINEAR_TOLERANCE) kept[kept.length - 1] = p;
    else kept.push(p);
  }
  const walls: Wall[] = [];
  for (let i = 1; i < kept.length; i++) walls.push([...kept[i - 1]!, ...kept[i]!]);
  return walls;
}

/** "ffRRGGBB" (Dungeondraft, ARGB) oder "RRGGBB" → "#rrggbb"; sonst null. */
export function uvttColor(raw: string | undefined): string | null {
  const hex = raw?.replace(/^#/, '').toLowerCase() ?? '';
  if (/^[0-9a-f]{8}$/.test(hex)) return `#${hex.slice(2)}`;
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return null;
}

/** Umgebungslicht → Dunkelheit 0..1 in 5-%-Schritten (wahrgenommene Helligkeit). */
function ambientDarkness(raw: string | undefined): number {
  const c = uvttColor(raw);
  if (!c) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return Math.round((1 - luminance) * 20) / 20;
}

/** Liest eine UVTT-Datei; wirft `UvttError` bei kaputtem Inhalt oder zu vielen Wänden/Türen/Lichtern. */
export function parseUvtt(raw: Buffer | string): UvttMap {
  let json: unknown;
  try {
    json = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  } catch {
    throw new UvttError('uvttInvalid');
  }
  const parsed = uvttSchema.safeParse(json);
  if (!parsed.success) throw new UvttError('uvttInvalid');
  const u = parsed.data;
  const g = u.resolution.pixels_per_grid;
  const ox = u.resolution.map_origin?.x ?? 0;
  const oy = u.resolution.map_origin?.y ?? 0;
  const px = (p: { x: number; y: number }): [number, number] => {
    const out: [number, number] = [round1((p.x - ox) * g), round1((p.y - oy) * g)];
    if (out.some((n) => Math.abs(n) > COORD_MAX)) throw new UvttError('uvttInvalid');
    return out;
  };

  const lines = [...(u.line_of_sight ?? []), ...(u.objects_line_of_sight ?? [])];
  if (lines.reduce((n, l) => n + l.length, 0) > MAX_TOTAL_POINTS)
    throw new UvttError('tooManyWalls');
  const walls = lines.flatMap((l) => polylineWalls(l.map(px)));
  if (walls.length > MAX_WALLS) throw new UvttError('tooManyWalls');

  const doors: Door[] = [];
  for (const portal of u.portals ?? []) {
    const [a, b] = [px(portal.bounds[0]!), px(portal.bounds[portal.bounds.length - 1]!)];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_DOOR_LENGTH) continue;
    doors.push({
      id: newId(),
      x1: a[0],
      y1: a[1],
      x2: b[0],
      y2: b[1],
      open: portal.closed === false,
    });
  }
  if (doors.length > MAX_DOORS) throw new UvttError('tooManyDoors');

  const lights = (u.lights ?? [])
    .filter((l) => l.range > 0)
    .map((l): UvttLight => {
      const [x, y] = px(l.position);
      // UVTT-Reichweite = Rand des Lichts; bei uns reicht dämmriges Licht doppelt so weit wie helles.
      const bright = Math.round(Math.max(0.5, l.range / 2 - LIGHT_TOKEN_SIZE / 2) * 2) / 2;
      return { x, y, light: Math.min(LIGHT_MAX, bright), color: uvttColor(l.color) ?? '#ffcc66' };
    });
  if (lights.length > MAX_UVTT_LIGHTS) throw new UvttError('tooManyLights');

  const width = Math.round(u.resolution.map_size.x * g);
  const height = Math.round(u.resolution.map_size.y * g);
  if (width > COORD_MAX || height > COORD_MAX) throw new UvttError('uvttInvalid');
  const image = Buffer.from(u.image, 'base64');
  if (image.length < 16) throw new UvttError('uvttInvalid');
  return {
    image,
    width,
    height,
    gridSize: g,
    walls,
    doors,
    lights,
    darkness: ambientDarkness(u.environment?.ambient_light),
  };
}

/** Szene und Lichtfiguren speichern (in einer Transaktion aufrufen). */
function insertScene(
  db: Db,
  adventureId: string,
  sceneId: string,
  name: string,
  assetId: string,
  map: UvttMap,
): void {
  const max = db
    .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
    .get(adventureId) as { m: number };
  db.prepare(
    `INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size,
     grid_visible, sort, walls, doors, darkness) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
  ).run(
    sceneId,
    adventureId,
    name,
    assetId,
    map.width,
    map.height,
    map.gridSize,
    Number(max.m) + 1,
    JSON.stringify(map.walls),
    JSON.stringify(map.doors),
    map.darkness,
  );
  const insertLight = db.prepare(
    `INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden,
     owner_player_id, locked, light) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, NULL, 1, ?)`,
  );
  for (const l of map.lights)
    insertLight.run(
      newId(),
      adventureId,
      sceneId,
      'Licht',
      l.color,
      l.x,
      l.y,
      LIGHT_TOKEN_SIZE,
      l.light,
    );
}

export interface ImportedScene {
  sceneId: string;
  asset: AssetRow;
  walls: number;
  doors: number;
  lights: number;
}

/** Neue Szene aus einer UVTT-Datei: Kartenbild, Raster, Wände, Türen, Lichtfiguren. */
export async function importUvttScene(
  db: Db,
  dataDir: string,
  adventureId: string,
  input: { name: string; file: Buffer },
): Promise<ImportedScene> {
  const map = parseUvtt(input.file);
  const asset = await storeAsset(db, dataDir, {
    adventureId,
    name: input.name,
    mime: 'image/png', // storeAsset liest jedes Bildformat (sharp), der Typ wählt nur „Bild“
    buffer: map.image,
  });
  const sceneId = newId();
  try {
    tx(db, () => insertScene(db, adventureId, sceneId, input.name, asset.id, map));
  } catch (err) {
    deleteAsset(db, dataDir, asset); // kein verwaistes Kartenbild
    throw err;
  }
  return {
    sceneId,
    asset,
    walls: map.walls.length,
    doors: map.doors.length,
    lights: map.lights.length,
  };
}
