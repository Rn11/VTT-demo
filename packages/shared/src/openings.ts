import { floorsOf } from './floors';
import { gridTransfer } from './grid';
import { inRegion, isActive, type Region } from './regions';
import type { Scene, Token } from './types';

/**
 * Öffnungen im Boden (Loch, Galerie, Schacht): Regionen, durch die man das Stockwerk darunter sieht.
 * Spieler bekommen vom Server nur den Ausschnitt in der Öffnung; die SL rechnet im Browser.
 */

/** Was von einer Figur weiter unten zu sehen ist; Stelle auf der oberen Karte. */
export type BelowToken = Pick<
  Token,
  'id' | 'name' | 'assetId' | 'color' | 'stance' | 'x' | 'y' | 'size' | 'ownerPlayerId' | 'hidden'
>;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Below {
  /** Obere Szene, zu der der Blick gehört. */
  sceneId: string;
  /** Kartenbild im Ausschnitt `rect` (obere Karte); `key` wechselt mit dem Inhalt. null = keine Karte. */
  map: { key: string; rect: Rect } | null;
  tokens: BelowToken[];
}

/** Öffnungen der Szene; Spieler blicken nur durch sichtbare. */
export const openingsOf = (scene: Pick<Scene, 'regions'>, isGm: boolean): Region[] =>
  (scene.regions ?? []).filter((r) => r.effect === 'opening' && isActive(r) && (isGm || r.visible));

/** Nächstes Stockwerk darunter (null = keins). */
export function floorBelow(scenes: readonly Scene[], scene: Scene): Scene | null {
  const floors = floorsOf(scenes, scene);
  const i = floors.findIndex((f) => f.id === scene.id);
  return i < 0 ? null : (floors[i + 1] ?? null);
}

/** Obere auf untere Karte: genaue Umkehrung von `gridTransfer(below, scene)` (rundet sonst anders). */
export function transferDown(scene: Scene, below: Scene): { scale: number; x: number; y: number } {
  const k = gridTransfer(below, scene);
  return { scale: 1 / k.scale, x: -k.x / k.scale, y: -k.y / k.scale };
}

type Point = { x: number; y: number };

/** Nächster Punkt auf dem Rand des Polygons. */
export function nearestOnEdge(points: readonly number[], p: Point): Point {
  const n = points.length / 2;
  let best: Point = { x: points[0]!, y: points[1]! };
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, ay, bx, by] = [
      points[2 * j]!,
      points[2 * j + 1]!,
      points[2 * i]!,
      points[2 * i + 1]!,
    ];
    const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const f = len2 ? ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / len2 : 0;
    const k = Math.max(0, Math.min(1, f));
    const q = { x: ax + k * (bx - ax), y: ay + k * (by - ay) };
    if (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y)) best = q;
  }
  return best;
}

/** Umriss aller Öffnungen, soweit darunter Karte liegt (ganze Pixel der oberen Karte), sonst null. */
export function openingRect(
  openings: readonly Pick<Region, 'points'>[],
  scene: Scene,
  below: Scene,
): Rect | null {
  const xs = openings.flatMap((r) => r.points.filter((_, i) => i % 2 === 0));
  const ys = openings.flatMap((r) => r.points.filter((_, i) => i % 2 === 1));
  const k = gridTransfer(below, scene);
  const x0 = Math.ceil(Math.max(0, k.x, Math.min(...xs)));
  const y0 = Math.ceil(Math.max(0, k.y, Math.min(...ys)));
  const x1 = Math.floor(Math.min(scene.mapWidth, k.x + below.mapWidth * k.scale, Math.max(...xs)));
  const y1 = Math.floor(
    Math.min(scene.mapHeight, k.y + below.mapHeight * k.scale, Math.max(...ys)),
  );
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Figuren des unteren Stockwerks, die in einer Öffnung zu sehen sind (Mitte darin oder die Figur
 * ragt deutlich hinein). `seen` prüft Nebel, Licht und Sicht: Figur unten, Stelle der Öffnung
 * oben, durch die man sie sieht (bei hineinragenden der nächste Punkt am Rand).
 */
export function tokensBelow(
  openings: readonly Region[],
  scene: Scene,
  below: Scene,
  tokens: readonly Token[],
  seen: (t: Token, through: Point) => boolean,
): BelowToken[] {
  const k = gridTransfer(below, scene);
  return tokens.flatMap((t) => {
    if (t.sceneId !== below.id) return [];
    const at = { x: Math.round(t.x * k.scale + k.x), y: Math.round(t.y * k.scale + k.y) };
    const reach = (t.size * scene.gridSize) / 4;
    const visible = openings.some((r) => {
      if (inRegion(r, at.x, at.y)) return seen(t, at);
      const edge = nearestOnEdge(r.points, at);
      return Math.hypot(edge.x - at.x, edge.y - at.y) <= reach && seen(t, edge);
    });
    if (!visible) return [];
    const { id, name, assetId, color, stance, size, ownerPlayerId, hidden } = t;
    return [{ id, name, assetId, color, stance, size, ownerPlayerId, hidden, ...at }];
  });
}
