import { z } from 'zod';

/** Ordner für Handouts, Notizen, Szenen, Bögen, Personen und Orte: nur ein Name je Eintrag, leer = kein Ordner. */
export const FOLDER_MAX = 60;
export const FOLDER_KINDS = ['handout', 'note', 'scene', 'character', 'lore'] as const;
export type FolderKind = (typeof FOLDER_KINDS)[number];
/** Listen, die die SL von Hand sortiert. */
export const SORTED_KINDS = ['scene', 'character'] as const;
export type SortedKind = (typeof SORTED_KINDS)[number];

export const folderName = z.string().trim().max(FOLDER_MAX);

const entryId = z.string().min(1).max(64);

export const folderMessages = [
  /** Ordner umbenennen; `to` leer = auflösen, vorhandener Name = zusammenlegen (nur SL). */
  z.object({
    type: z.literal('folder.rename'),
    kind: z.enum(FOLDER_KINDS),
    from: folderName.min(1),
    to: folderName,
  }),
  /**
   * Szene oder Bogen einordnen (nur SL). `before`: vor diesen Eintrag des Ordners, null = ans Ende;
   * fehlt es, wechselt nur der Ordner.
   */
  z.object({
    type: z.literal('folder.place'),
    kind: z.enum(SORTED_KINDS),
    id: entryId,
    folder: folderName,
    before: entryId.nullable().optional(),
  }),
] as const;

export interface FolderGroup<T> {
  /** Leer = Einträge ohne Ordner. */
  name: string;
  items: T[];
}

/** Nach Ordnern gruppieren: Ordner alphabetisch, Einträge ohne Ordner zuletzt; Reihenfolge darin bleibt. */
export function groupByFolder<T extends { folder?: string }>(
  items: readonly T[],
): FolderGroup<T>[] {
  const names = [...new Set(items.map((i) => i.folder ?? ''))].sort(
    (a, b) => Number(!a) - Number(!b) || a.localeCompare(b, 'de', { numeric: true }),
  );
  return names.map((name) => ({ name, items: items.filter((i) => (i.folder ?? '') === name) }));
}

/** Bögen: von Hand sortierte zuerst, übrige nach Namen dahinter. */
export function compareSheets(
  a: { name: string; sort?: number },
  b: { name: string; sort?: number },
): number {
  if (a.sort !== undefined && b.sort !== undefined && a.sort !== b.sort) return a.sort - b.sort;
  return (
    Number(a.sort === undefined) - Number(b.sort === undefined) ||
    a.name.localeCompare(b.name, 'de', { numeric: true })
  );
}
