import { z } from 'zod';
import { PROPS_MAX } from './props';
import { SCENE_LIGHTS_MAX } from './lights';
import { REGIONS_MAX } from './regions';
import { snapToGrid, type Grid } from './grid';
import { TOKEN_GROUP_MAX } from './tokenGroup';
import type { Character, DrawingKind, Token } from './types';

/**
 * Bausteine (wie Owlbear Prefabs): Figuren samt Licht und Bogen, Zeichnungen, Regionen, Objekte und feste
 * Lichter eines  * Kartenausschnitts als Vorlage. Nur die Spielleitung kennt sie. Der Inhalt bleibt auf dem Server
 * (server/prefabs.ts), der Client bekommt Anzahlen und Umriss.
 */
export interface Prefab {
  id: string;
  name: string;
  tokens: number;
  drawings: number;
  regions: number;
  props: number;
  lights: number;
  box: PrefabBox;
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
  }),
  z.object({ type: z.literal('prefab.rename'), id, name }),
  z.object({ type: z.literal('prefab.delete'), id }),
  /** Vorlage in eine Szene setzen; der Server rastet die Stelle ein. */
  z.object({ type: z.literal('prefab.place'), id, sceneId: id, x: coord, y: coord }),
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

/** Passt die Figur in einen Baustein? Spielerfiguren, Begleiter und Beschworenes gehören nicht hinein. */
export function prefabToken(
  t: Pick<Token, 'ownerPlayerId' | 'summon'>,
  sheet: Pick<Character, 'ownerPlayerId' | 'companionOf'> | null | undefined,
): boolean {
  return !t.ownerPlayerId && !t.summon && !sheet?.ownerPlayerId && !sheet?.companionOf;
}
