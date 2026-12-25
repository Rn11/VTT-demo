import { z } from 'zod';
import type { Asset } from './types';

/** Bibliothek (#154): Namen, Schlagworte und Speicherbelegung der Dateien eines Abenteuers. */
export const ASSET_NAME_MAX = 120;
export const TAG_MAX = 30;
export const TAGS_MAX = 10;
/** Höchstens so viele Dateien auf einmal löschen. */
export const CLEANUP_MAX = 5000;

const withoutControls = (s: string) => s.replace(/\p{Cc}/gu, '').trim();

/** Schlagworte säubern: ohne leere, zu lange und doppelte (Groß-/Kleinschreibung zählt nicht). */
export function cleanTags(tags: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of tags) {
    const tag = withoutControls(raw.replace(/,/g, ' ')).slice(0, TAG_MAX).trim();
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) seen.set(key, tag);
  }
  return [...seen.values()].slice(0, TAGS_MAX);
}

/** Eingabefeld „Wald, Nacht“ in Schlagworte zerlegen. */
export const parseTags = (input: string): string[] => cleanTags(input.split(','));

export const assetUpdateSchema = z.object({
  name: z.string().max(ASSET_NAME_MAX).transform(withoutControls).pipe(z.string().min(1)),
  tags: z.array(z.string().max(TAG_MAX)).max(TAGS_MAX).transform(cleanTags),
});
export type AssetUpdate = z.input<typeof assetUpdateSchema>;

/** Schlagworte mehrerer Dateien zugleich: hinzufügen und entfernen. */
export const retagSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(CLEANUP_MAX),
  add: z.array(z.string().max(TAG_MAX)).max(TAGS_MAX).default([]).transform(cleanTags),
  remove: z.array(z.string().max(TAG_MAX)).max(TAGS_MAX).default([]).transform(cleanTags),
});

export interface RetagResult {
  changed: number;
  /** Dateien, bei denen nicht alle neuen Schlagworte Platz fanden. */
  full: number;
}

/** Erst entfernen, dann anhängen, was noch passt; vorhandene Schreibweisen bleiben. */
export function retag(
  tags: readonly string[],
  { add, remove }: { add: readonly string[]; remove: readonly string[] },
): { tags: string[]; full: boolean } {
  const without = (list: readonly string[], drop: readonly string[]) => {
    const keys = new Set(drop.map((x) => x.toLowerCase()));
    return list.filter((x) => !keys.has(x.toLowerCase()));
  };
  const kept = without(tags, remove);
  const wanted = [...kept, ...without(add, kept)];
  return { tags: cleanTags(wanted), full: wanted.length > TAGS_MAX };
}

export const cleanupSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(CLEANUP_MAX),
});

/** Alle vergebenen Schlagworte, alphabetisch, je Schreibweise ohne Rücksicht auf Groß/Klein einmal. */
export function tagsOf(assets: readonly Pick<Asset, 'tags'>[]): string[] {
  const seen = new Map<string, string>();
  for (const tag of assets.flatMap((a) => a.tags))
    if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
}

/** Jedes Wort der Suche muss im Namen oder in einem Schlagwort vorkommen. */
export function matchesAsset(asset: Pick<Asset, 'name' | 'tags'>, query: string): boolean {
  const text = [asset.name, ...asset.tags].join('\n').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export interface StorageFile {
  id: string;
  /** Byte samt Vorschau, bewegter Fassung und Seitenbildern. */
  size: number;
  /** Irgendwo im Abenteuer eingesetzt (Karte, Figur, Handout, Vorlage, Protokoll …). */
  used: boolean;
}

export interface StorageReport {
  /** Byte aller Dateien des Abenteuers. */
  total: number;
  files: StorageFile[];
}

/** Byte je Abenteuer der angemeldeten Spielleitung. */
export interface StorageTotals {
  sizes: Record<string, number>;
}

/** Stand der Sicherungen auf der Übersicht (nur für das zuerst angelegte Konto). */
export interface BackupStatus {
  /** Tägliche Sicherung der Datenbank; null = ausgeschaltet. `failedAt`: letzter Versuch scheiterte. */
  daily: { lastAt: number | null; failedAt: number | null } | null;
  /** Letzte ganz geladene Vollsicherung. */
  fullAt: number | null;
  /** Gerade wird eine Vollsicherung geladen (oder steht dafür bereit). */
  fullActive: boolean;
}

export interface CleanupResult {
  deleted: number;
  freed: number;
}
