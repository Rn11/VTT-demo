import { z } from 'zod';
import {
  CELL_MAX,
  cellAt,
  cellCenter,
  cellKey,
  cellLine,
  cellSpec,
  parseCellKey,
  sameSpec,
  type CellSpec,
  type Cell,
  type CellGrid,
} from './cells';
import { HOUR, MINUTE } from './gametime';
import type { Scene } from './types';

/**
 * Reisen auf der Überlandkarte: Gelände je Rasterfeld, Reisetempo und Tabellen für Begegnungen.
 * Der Server stellt beim Reisen die Spielzeit vor, deckt die Felder am Weg auf und würfelt je Feld,
 * ob etwas dazwischenkommt. Alles davon ist SL-Wissen.
 */
export const TERRAINS = [
  'plain',
  'road',
  'forest',
  'hills',
  'mountains',
  'swamp',
  'desert',
  'water',
] as const;
export type Terrain = (typeof TERRAINS)[number];

/** Schwieriges Gelände: halbes Reisetempo (5e). */
const SLOW_TERRAIN: readonly Terrain[] = ['forest', 'hills', 'mountains', 'swamp', 'desert'];
export const terrainFactor = (t: Terrain): number => (SLOW_TERRAIN.includes(t) ? 2 : 1);

export const PACES = ['slow', 'normal', 'fast'] as const;
export type Pace = (typeof PACES)[number];
/** Reisetempo in km je Stunde (5e: 3, 4,5 und 6 km). */
export const PACE_KMH: Record<Pace, number> = { slow: 3, normal: 4.5, fast: 6 };

/** Höchstzahl Felder mit eigenem Gelände je Szene. */
export const TRAVEL_MAX_CELLS = 5000;
/** Höchstzahl Felder einer Reise. */
export const TRAVEL_MAX_STEPS = 100;
/** Längste Reise am Stück. */
export const TRAVEL_MAX_SECONDS = 365 * 24 * HOUR;
/** Höchstzahl Felder je Mal-Nachricht. */
export const PAINT_MAX_CELLS = 500;
export const SIGHT_MAX = 3;
/** Vorschlag, wenn die Szene noch in Metern misst: Kilometer je Feld. */
export const TRAVEL_CELL_KM = 10;

export interface Travel {
  pace: Pace;
  /** Gelände aller Felder ohne eigenen Eintrag. */
  base: Terrain;
  /** Gelände je Feld (`cellKey`). */
  cells: Record<string, Terrain>;
  /** Tabelle für Begegnungen je Gelände. */
  tables: Partial<Record<Terrain, string>>;
  /** Chance auf eine Begegnung je Feld in Prozent. */
  chance: number;
  /** So viele Felder um den Weg deckt die Reise auf. */
  sight: number;
}

export const DEFAULT_TRAVEL: Travel = {
  pace: 'normal',
  base: 'plain',
  cells: {},
  tables: {},
  chance: 15,
  sight: 1,
};

const terrain = z.enum(TERRAINS);
const id = z.string().min(1).max(64);
const chance = z.number().int().min(0).max(100);
const sight = z.number().int().min(0).max(SIGHT_MAX);
/** Felder als Paare [a0, b0, a1, b1, …]. */
export const cellPairs = z
  .array(z.number().int().min(-CELL_MAX).max(CELL_MAX))
  .min(2)
  .max(PAINT_MAX_CELLS * 2)
  .refine((p) => p.length % 2 === 0);

export const travelSchema = z.object({
  pace: z.enum(PACES),
  base: terrain,
  cells: z
    .record(z.string().max(12), terrain)
    .refine(
      (c) =>
        Object.keys(c).length <= TRAVEL_MAX_CELLS &&
        Object.keys(c).every((k) => parseCellKey(k) !== null),
    ),
  tables: z.partialRecord(terrain, id),
  chance,
  sight,
});

const mapCoord = z.number().min(-100_000).max(100_000);

export const travelMessages = [
  /** Reise-Einstellungen der Szene (SL); `tables`: null entfernt die Tabelle des Geländes. */
  z.object({
    type: z.literal('travel.update'),
    sceneId: id,
    pace: z.enum(PACES).optional(),
    base: terrain.optional(),
    chance: chance.optional(),
    sight: sight.optional(),
    table: z.object({ terrain, tableId: id.nullable() }).optional(),
  }),
  /** Gelände auf Felder malen (SL); null = wieder das übliche Gelände der Karte. */
  z.object({
    type: z.literal('travel.paint'),
    sceneId: id,
    terrain: terrain.nullable(),
    at: cellPairs,
  }),
  /** Figuren reisen lassen (SL); die erste geht ins Zielfeld, die übrigen halten Abstand. */
  z.object({
    type: z.literal('travel.go'),
    sceneId: id,
    ids: z.array(id).min(1).max(50),
    to: z.object({ x: mapCoord, y: mapCoord }),
  }),
] as const;

export const travelOf = (scene: Pick<Scene, 'travel'>): Travel => scene.travel ?? DEFAULT_TRAVEL;

export const terrainAt = (t: Travel, c: Cell): Terrain => t.cells[cellKey(c)] ?? t.base;

/** Gelände auf Felder malen; `null` oder das übliche Gelände löscht den Eintrag. */
export function paintTerrain(t: Travel, cells: readonly Cell[], paint: Terrain | null): Travel {
  const next = { ...t.cells };
  for (const c of cells) {
    if (paint === null || paint === t.base) delete next[cellKey(c)];
    else next[cellKey(c)] = paint;
  }
  return { ...t, cells: next };
}

/** Raster verschoben oder geändert: Gelände bleibt an seiner Stelle auf der Karte. */
export function regridTerrain(t: Travel, from: CellSpec, to: CellSpec): Travel {
  if (sameSpec(from, to)) return t;
  const cells = Object.fromEntries(
    Object.entries(t.cells).flatMap(([key, terrain]) => {
      const cell = parseCellKey(key);
      return cell ? [[cellKey(cellAt(cellCenter(cell, from), to)), terrain] as const] : [];
    }),
  );
  return { ...t, cells };
}

const KM_PER_MILE = 1.609344;
const KM_PER_FOOT = 0.0003048;

/** Kilometer je Rasterfeld (Einheiten km, Meilen, m und Fuß; Unbekanntes zählt als km). */
export function kmPerCell(scene: Pick<Scene, 'gridDistance' | 'gridUnit'>): number {
  const u = scene.gridUnit.trim().toLowerCase();
  if (/^(m|meters?|metres?|meter)$/.test(u)) return scene.gridDistance / 1000;
  if (/^(ft\.?|feet|foot|fuß)$/.test(u)) return scene.gridDistance * KM_PER_FOOT;
  if (/^(mi\.?|miles?|meilen?)$/.test(u)) return scene.gridDistance * KM_PER_MILE;
  return scene.gridDistance;
}

/** Misst die Szene in Metern oder Fuß, ist sie (noch) keine Überlandkarte. */
export const isOverland = (scene: Pick<Scene, 'gridUnit'>): boolean =>
  kmPerCell({ gridDistance: 1, gridUnit: scene.gridUnit }) >= 1;

export interface TravelLeg {
  cell: Cell;
  terrain: Terrain;
  /** Sekunden für dieses Feld. */
  seconds: number;
}

type TravelScene = CellGrid & Pick<Scene, 'gridDistance' | 'gridUnit' | 'travel'>;

/** Gerader Weg über die Felder: Gelände und Dauer jedes betretenen Feldes. */
export function planTravel(
  scene: TravelScene,
  from: { x: number; y: number },
  to: { x: number; y: number },
): TravelLeg[] {
  const spec = cellSpec(scene);
  const travel = travelOf(scene);
  const hours = kmPerCell(scene) / PACE_KMH[travel.pace];
  return cellLine(cellAt(from, spec), cellAt(to, spec), spec).map((cell) => {
    const terrain = terrainAt(travel, cell);
    return { cell, terrain, seconds: hours * terrainFactor(terrain) * HOUR };
  });
}

/** Dauer auf ganze Minuten, mindestens eine. */
export function travelSeconds(legs: readonly TravelLeg[]): number {
  if (legs.length === 0) return 0;
  const sum = legs.reduce((n, l) => n + l.seconds, 0);
  return Math.max(1, Math.round(sum / MINUTE)) * MINUTE;
}

/** Zu weit für eine Reise am Stück (Felder oder Dauer)? */
export const travelTooFar = (legs: readonly TravelLeg[]): boolean =>
  legs.length > TRAVEL_MAX_STEPS || travelSeconds(legs) > TRAVEL_MAX_SECONDS;
