import {
  EMPTY_FOG,
  builtinEntry,
  entryToSheetItem,
  itemStats,
  srdEntry,
  localizeEntry,
  statsField,
  type CompendiumEntry,
  type Edition,
  type PartyItemInput,
  type RegionInput,
} from '@vtt/shared';
import { LAYOUT_CELL, layoutWalls, type MapLayout } from '@vtt/shared/mapgen';
import type { z } from 'zod';
import type { exportSchema } from '../exporter';
import { layoutDoors, mergeLights } from '../mapbuild';
import type { Titled } from './texts';

/** Bausteine für alle Einstiegsabenteuer: Felder, Notizen, Übergänge, Szenen, Beute. */

export type StarterLang = 'de' | 'en';
/** Abenteuer, wie es in einer Exportdatei steht. */
export type Data = z.input<typeof exportSchema>;
export type SceneData = Data['scenes'][number];
export type Cell = readonly [x: number, y: number];

/** Feld und Einheit der Karten (Vorgabe neuer Szenen). */
export const GRID = { gridDistance: 1.5, gridUnit: 'm' } as const;

/** Mitte eines Felds in Kartenpixeln. */
export const mid = (cell: number): number => Math.round((cell + 0.5) * LAYOUT_CELL);
export const at = ([x, y]: Cell) => ({ x: mid(x), y: mid(y) });

/** Rechteck in Feldern als Vieleck. */
export function area(x: number, y: number, w: number, h: number): number[] {
  const [x0, y0, x1, y1] = [x, y, x + w, y + h].map((n) => n * LAYOUT_CELL) as [
    ...[number, number, number, number],
  ];
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

export function entryOf(id: string, lang: StarterLang): CompendiumEntry {
  const entry = builtinEntry(id);
  if (!entry) throw new Error(`Kompendium-Eintrag ${id} fehlt`);
  const local = localizeEntry(entry, lang);
  return lang === 'en' ? { ...local, name: entry.nameEn || entry.name } : local;
}

/** Kennung eines SRD-Eintrags in der Fassung des Regelstands. */
export function srdId(kind: 'i' | 'm', key: string, edition: Edition): string {
  const entry = srdEntry(kind, key, edition);
  if (!entry) throw new Error(`Kompendium-Eintrag ${key} fehlt (${edition})`);
  return entry.id;
}

/** Gegenstand aus dem Kompendium als Beute, mit seinen Werten. */
export function treasure(id: string, qty: number, lang: StarterLang): PartyItemInput {
  const it = entryToSheetItem(entryOf(id, lang));
  return { name: it.name, qty, note: it.note, ...statsField(itemStats(it)) };
}

export const pin = (
  key: string,
  cell: Cell,
  { title, body }: Titled,
  icon: 'info' | 'door' | 'star' | 'alert' | 'secret',
  handoutId: string | null = null,
) => ({
  ...at(cell),
  ...{ id: `pin-${key}`, title, text: body, icon, visible: false, handoutId },
});

export const PLAIN = { trap: null, targetId: null, soundId: null, volume: 0.8 } as const;

/** Ausgang, der die ganze Gruppe in eine andere Szene mitnimmt. */
export const passage = (id: string, name: string, points: number[], targetId: string) =>
  ({
    ...PLAIN,
    id,
    name,
    points,
    effect: 'teleport',
    visible: true,
    targetId,
    group: true,
  }) satisfies RegionInput;

/** Wasser: schwieriges Gelände, für alle sichtbar. */
export const water = (id: string, name: string, points: number[]) =>
  ({ ...PLAIN, id, name, points, effect: 'difficult', visible: true }) satisfies RegionInput;

/** Szene mit Wänden, Türen und Lichtern aus dem Bauplan. */
export function baseScene(id: string, name: string, sort: number, layout: MapLayout) {
  return {
    ...{ id, name, sort, layout, mapAssetId: `map-${id}`, ...GRID },
    mapWidth: layout.w * LAYOUT_CELL,
    mapHeight: layout.h * LAYOUT_CELL,
    gridSize: LAYOUT_CELL,
    gridVisible: true,
    walls: layoutWalls(layout),
    doors: layoutDoors(layout),
    lights: mergeLights(layout, []),
    fog: EMPTY_FOG,
  } satisfies SceneData;
}
