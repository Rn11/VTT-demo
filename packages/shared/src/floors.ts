import { z } from 'zod';
import type { Scene } from './types';

/**
 * Stockwerke: Szenen eines Gebäudes, übereinander gestapelt. Jedes Stockwerk ist eine eigene Szene
 * mit eigener Karte, Wänden, Licht und Nebel; Spieler sehen nur das ihrer Figur. Treppen sind
 * Teleport-Regionen mit Ziel auf einem anderen Stockwerk.
 */
export interface SceneLevel {
  /** Gemeinsame Kennung aller Szenen des Gebäudes. */
  building: string;
  /** 0 = Erdgeschoss, darüber positiv, Keller negativ. */
  floor: number;
}

export const FLOOR_MIN = -20;
export const FLOOR_MAX = 100;

/** Alle Stockwerke des Gebäudes dieser Szene, von oben nach unten (leer ohne Gebäude). */
export function floorsOf<S extends Pick<Scene, 'level'>>(
  scenes: readonly S[],
  scene: Pick<Scene, 'level'>,
): S[] {
  const building = scene.level?.building;
  if (!building) return [];
  return scenes
    .filter((s) => s.level?.building === building)
    .sort((a, b) => b.level!.floor - a.level!.floor);
}

/** Gehören beide Szenen zum selben Gebäude? */
export const sameBuilding = (a: Pick<Scene, 'level'>, b: Pick<Scene, 'level'>): boolean =>
  !!a.level && a.level.building === b.level?.building;

const id = z.string().min(1).max(64);

export const floorMessages = [
  /** Neues leeres Stockwerk über dem obersten bzw. unter dem untersten (nur SL). */
  z.object({
    type: z.literal('floor.add'),
    sceneId: id,
    where: z.enum(['above', 'below']),
    name: z.string().trim().min(1).max(120),
  }),
  /** Vorhandene Szene als oberstes Stockwerk an `to` hängen; null = aus dem Gebäude lösen. */
  z.object({ type: z.literal('floor.link'), sceneId: id, to: id.nullable() }),
  /** Stockwerk mit dem nächsten darüber/darunter tauschen. */
  z.object({ type: z.literal('floor.shift'), sceneId: id, dir: z.enum(['up', 'down']) }),
  /** Figur auf ein anderes Stockwerk setzen (gleiche Stelle); ihr Spieler folgt. */
  z.object({ type: z.literal('floor.token'), id, sceneId: id }),
] as const;
