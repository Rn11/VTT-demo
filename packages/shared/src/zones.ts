import { z } from 'zod';
import { FOG_ALL, fullRect } from './fog';
import type { Fog, Scene } from './types';

/**
 * Szene ohne Karte: Figuren stehen in Gruppen statt auf Feldern. Die Gruppen liegen in einer gedachten
 * Reihe, der Abstand zur vorigen ist eine Stufe. Jede Gruppe hat eine feste Stelle auf dieser Reihe, an
 * der alle ihre Figuren stehen: So rechnen Reichweite, Nahkampf, Auren und Gelegenheitsangriffe wie
 * auf der Karte, ohne eigene Regeln.
 */
export const ZONE_GAPS = ['beside', 'near', 'far'] as const;
export type ZoneGap = (typeof ZONE_GAPS)[number];

/** Felder zu 1,5 m je Stufe: 1,5 m, 9 m und 18 m. */
export const GAP_CELLS: Record<ZoneGap, number> = { beside: 1, near: 6, far: 12 };

export const ZONES_MAX = 12;
export const ZONE_NAME_MAX = 60;

export interface SceneZone {
  id: string;
  name: string;
  /** Stelle in der Reihe in Feldern, vom Server aus den Abständen berechnet. */
  at: number;
  /** Abstand zur vorigen Gruppe (die erste: ohne Bedeutung). Nur SL. */
  gap?: ZoneGap;
  /** Verborgen: Spieler sehen weder die Gruppe noch, wer darin steht (eigene Figuren schon). Nur SL. */
  hidden?: true;
}

/** Festes Raster aller Szenen ohne Karte; Spieler erfahren daraus nicht, wie viele Gruppen es gibt. */
export const ZONE_GRID = {
  gridSize: 50,
  gridDistance: 1.5,
  gridUnit: 'm',
  mapWidth: (ZONES_MAX * GAP_CELLS.far + 2) * 50,
  mapHeight: 200,
} as const;

const id = z.string().min(1).max(64);
const zoneName = z.string().trim().min(1).max(ZONE_NAME_MAX);

export const zoneInputSchema = z.object({
  /** Fehlt = neue Gruppe. */
  id: id.optional(),
  name: zoneName,
  gap: z.enum(ZONE_GAPS),
  hidden: z.literal(true).optional(),
});
export type ZoneInput = z.infer<typeof zoneInputSchema>;

export const zoneListSchema = z.array(zoneInputSchema).min(1).max(ZONES_MAX);

/** Alle Gruppen einer Szene in neuer Reihenfolge; wessen Gruppe fehlt, rückt in die nächstgelegene. */
export const zoneMessages = [
  z.object({ type: z.literal('zones.save'), sceneId: id, zones: zoneListSchema }),
] as const;

/** Stellen aus den Abständen berechnen; doppelte und fehlende IDs bekommen neue. */
export function layoutZones(list: readonly ZoneInput[], newId: () => string): SceneZone[] {
  const used = new Set<string>();
  let at = 1;
  return list.map((z, i) => {
    const zoneId = z.id && !used.has(z.id) ? z.id : newId();
    used.add(zoneId);
    if (i > 0) at += GAP_CELLS[z.gap];
    return { id: zoneId, name: z.name, at, gap: z.gap, ...(z.hidden ? { hidden: z.hidden } : {}) };
  });
}

type Zoned = Pick<Scene, 'zones'>;

/** Stelle der Gruppe in Kartenpixeln. */
export const zoneSpot = (zone: Pick<SceneZone, 'at'>): { x: number; y: number } => ({
  x: zone.at * ZONE_GRID.gridSize,
  y: ZONE_GRID.mapHeight / 2,
});

/** Gruppe, der eine Stelle am nächsten liegt. */
export function zoneNear<T extends Pick<SceneZone, 'at'>>(
  zones: readonly T[],
  x: number,
): T | undefined {
  const off = (zone: T) => Math.abs(zoneSpot(zone).x - x);
  return zones.reduce<T | undefined>((a, b) => (a && off(a) <= off(b) ? a : b), undefined);
}

/**
 * Gruppe, in der die Figur steht. `undefined` bei Spielern: Eine eigene Figur steht in einer Gruppe,
 * die sie nicht kennen.
 */
export function zoneOf<T extends Pick<SceneZone, 'at'>>(
  zones: readonly T[],
  t: { x: number },
): T | undefined {
  const zone = zoneNear(zones, t.x);
  return zone && Math.abs(zoneSpot(zone).x - t.x) < ZONE_GRID.gridSize / 2 ? zone : undefined;
}

/** Stufe zwischen zwei Stellen der Reihe (Felder). */
export function gapBetween(a: number, b: number): ZoneGap {
  const cells = Math.abs(a - b);
  if (cells <= GAP_CELLS.beside) return 'beside';
  return cells <= GAP_CELLS.near ? 'near' : 'far';
}

/**
 * Verborgene Gruppen als Nebel: Jede Prüfung, was Spieler sehen, gilt damit auch ohne Karte. Der
 * Bereich reicht bis zur Mitte der Nachbargruppen, also auch über kurz verrückte Figuren.
 */
export function zoneFog(zones: readonly SceneZone[]): Fog {
  if (!zones.some((zone) => zone.hidden)) return { enabled: false, shapes: [] };
  const edge = (i: number): number => {
    const [a, b] = [zones[i - 1], zones[i]];
    if (!a) return -FOG_ALL;
    return b ? (zoneSpot(a).x + zoneSpot(b).x) / 2 : FOG_ALL;
  };
  const hidden = zones.flatMap((zone, i) => {
    if (!zone.hidden) return [];
    const [l, r] = [edge(i), edge(i + 1)];
    return [
      {
        op: 'hide' as const,
        points: [l, -FOG_ALL, r, -FOG_ALL, r, FOG_ALL, l, FOG_ALL],
      },
    ];
  });
  return { enabled: true, shapes: [fullRect('reveal'), ...hidden] };
}

/** Für Spieler: ohne verborgene Gruppen und ohne die Einstellungen der SL. */
export const playerZones = (zones: readonly SceneZone[]): SceneZone[] =>
  zones.flatMap(({ id: zoneId, name, at, hidden }) => (hidden ? [] : [{ id: zoneId, name, at }]));

/** Szene ohne Karte? */
export const isMapless = (scene: Zoned | null | undefined): boolean => !!scene?.zones;

/** Aktionen, die eine Karte brauchen (Anfang des Nachrichtentyps). */
const MAP_ONLY = [
  'fog.',
  'explored.',
  'walls.',
  'door.',
  'chest.',
  'trap.',
  'region.',
  'pin.',
  'loot.',
  'prop.',
  'light.',
  'darkzone.',
  'area.wind',
  'floor.',
  'travel.',
  'prefab.',
  'drawing.',
  'map.',
  'screen.',
] as const;

export const needsMap = (type: string): boolean => MAP_ONLY.some((p) => type.startsWith(p));
