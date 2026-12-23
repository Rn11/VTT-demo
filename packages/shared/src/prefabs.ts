import { z } from 'zod';
import { PROPS_MAX } from './props';
import { SCENE_LIGHTS_MAX } from './lights';
import { REGIONS_MAX } from './regions';
import { snapToGrid, type Grid } from './grid';
import { LOOT_MAX } from './loot';
import { PINS_MAX } from './pins';
import { TOKEN_GROUP_MAX } from './tokenGroup';
import type { Character, DrawingKind, GridType, Token } from './types';
import { MAX_DOORS, MAX_WALLS, type Wall } from './walls';

/**
 * Bausteine (wie Owlbear Prefabs): Figuren samt Licht und Bogen, Zeichnungen, Regionen, Objekte, feste
 * Lichter, Wände, Türen, Kartennotizen und Beute eines Kartenausschnitts als Vorlage. Nur die
 * Spielleitung kennt sie. Der Inhalt bleibt auf dem Server (server/prefabs.ts), der Client bekommt
 * Anzahlen und Umriss.
 */
export interface Prefab {
  id: string;
  name: string;
  tokens: number;
  drawings: number;
  regions: number;
  props: number;
  lights: number;
  walls: number;
  doors: number;
  pins: number;
  loot: number;
  box: PrefabBox;
}

/** Baustein aus einem anderen eigenen Abenteuer. */
export interface LibraryPrefab extends Prefab {
  adventureId: string;
  adventureName: string;
}

/** Umriss in Feldern, bezogen auf die Stelle, an der der Baustein gesetzt wird. */
export interface PrefabBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MAX_PREFABS = 100;
/** Zeichnungen je Baustein; Figuren höchstens `TOKEN_GROUP_MAX`, Regionen `REGIONS_MAX`. */
export const PREFAB_MAX_DRAWINGS = 300;
export const PREFAB_NAME_MAX = 80;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(PREFAB_NAME_MAX);
const coord = z.number().finite().min(-100_000).max(100_000);

export const prefabMessages = [
  /** Teile einer Szene als Vorlage speichern (nur SL). */
  z.object({
    type: z.literal('prefab.create'),
    sceneId: id,
    name,
    tokenIds: z.array(id).max(TOKEN_GROUP_MAX),
    drawingIds: z.array(id).max(PREFAB_MAX_DRAWINGS),
    regionIds: z.array(id).max(REGIONS_MAX),
    /** Fehlt bei Tabs, die vor einem Update geöffnet wurden. */
    propIds: z.array(id).max(PROPS_MAX).default([]),
    lightIds: z.array(id).max(SCENE_LIGHTS_MAX).default([]),
    /** Wände haben keine ID: Strecken, wie sie in der Szene stehen. */
    walls: z
      .array(z.tuple([coord, coord, coord, coord]))
      .max(MAX_WALLS)
      .default([]),
    doorIds: z.array(id).max(MAX_DOORS).default([]),
    pinIds: z.array(id).max(PINS_MAX).default([]),
    lootIds: z.array(id).max(LOOT_MAX).default([]),
  }),
  z.object({ type: z.literal('prefab.rename'), id, name }),
  z.object({ type: z.literal('prefab.delete'), id }),
  /** Vorlage in eine Szene setzen; der Server rastet Stelle und Drehung ein. */
  z.object({
    type: z.literal('prefab.place'),
    id,
    sceneId: id,
    x: coord,
    y: coord,
    /** Drehung im Uhrzeigersinn in Grad; fehlt = wie gespeichert. */
    turn: z.number().int().min(0).lt(360).optional(),
  }),
] as const;

type Point = { x: number; y: number };

/** Umschließendes Rechteck in Kartenpixeln. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function pointBounds(points: readonly number[]): Bounds {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** Strecke einer Wand oder Tür ohne Oberkante, z. B. zum Vergleichen. */
export const wallLine = ([x1, y1, x2, y2]: Wall): [number, number, number, number] => [
  x1,
  y1,
  x2,
  y2,
];

/** Kreis und Explosion sind als Mitte + Randpunkt gespeichert. */
export function drawingBounds(d: { kind: DrawingKind; points: readonly number[] }): Bounds {
  if ((d.kind !== 'circle' && d.kind !== 'burst') || d.points.length < 4)
    return pointBounds(d.points);
  const [x, y, x1, y1] = d.points as [number, number, number, number];
  const r = Math.hypot(x1 - x, y1 - y);
  return { left: x - r, top: y - r, right: x + r, bottom: y + r };
}

export function tokenBounds(t: Pick<Token, 'x' | 'y' | 'size'>, gridSize: number): Bounds {
  const r = (t.size * gridSize) / 2;
  return { left: t.x - r, top: t.y - r, right: t.x + r, bottom: t.y + r };
}

export function unionBounds(list: readonly Bounds[]): Bounds {
  return {
    left: Math.min(...list.map((b) => b.left)),
    top: Math.min(...list.map((b) => b.top)),
    right: Math.max(...list.map((b) => b.right)),
    bottom: Math.max(...list.map((b) => b.bottom)),
  };
}

export const boundsCenter = (b: Bounds): Point => ({
  x: (b.left + b.right) / 2,
  y: (b.top + b.bottom) / 2,
});

/**
 * Bezugspunkt: nächste Feldecke (Hex: Feldmitte). Beim Speichern und Setzen gleich gerechnet,
 * deshalb stehen Figuren danach wieder genau auf Feldern.
 */
export const prefabAnchor = (p: Point, grid: Grid): Point => snapToGrid(p, 2, grid);

/** Drehschritt in Grad: Danach liegen Felder wieder auf Feldern. */
export const prefabTurnStep = (type: GridType): number => (type === 'hex' ? 60 : 90);

/** Nächste Drehung, die zum Raster passt (0 bis unter 360 Grad). */
export function snapTurn(deg: number, type: GridType): number {
  const step = prefabTurnStep(type);
  return (((Math.round(deg / step) * step) % 360) + 360) % 360;
}

/** Punkt im Uhrzeigersinn um die Setzstelle (Ursprung) drehen; bei 90-Grad-Schritten genau. */
export function turnPoint({ x, y }: Point, deg: number): Point {
  const exact = (v: number) => Math.round(v * 1e12) / 1e12;
  const cos = exact(Math.cos((deg * Math.PI) / 180));
  const sin = exact(Math.sin((deg * Math.PI) / 180));
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** Ecken des gedrehten Umrisses in Feldern, beginnend mit der (ursprünglich) linken oberen. */
export function turnedCorners(b: PrefabBox, deg: number): Point[] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ].map((p) => turnPoint(p, deg));
}

/** Passt die Figur in einen Baustein? Spielerfiguren, Begleiter und Beschworenes gehören nicht hinein. */
export function prefabToken(
  t: Pick<Token, 'ownerPlayerId' | 'summon'>,
  sheet: Pick<Character, 'ownerPlayerId' | 'companionOf'> | null | undefined,
): boolean {
  return !t.ownerPlayerId && !t.summon && !sheet?.ownerPlayerId && !sheet?.companionOf;
}
