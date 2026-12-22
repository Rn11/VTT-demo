import { z } from 'zod';

/** Ordner für Handouts und Notizen: nur ein Name je Eintrag, leer = kein Ordner. */
export const FOLDER_MAX = 60;
export const FOLDER_KINDS = ['handout', 'note'] as const;
export type FolderKind = (typeof FOLDER_KINDS)[number];

export const folderName = z.string().trim().max(FOLDER_MAX);

export const folderMessages = [
  /** Ordner umbenennen; `to` leer = auflösen, vorhandener Name = zusammenlegen (nur SL). */
  z.object({
    type: z.literal('folder.rename'),
    kind: z.enum(FOLDER_KINDS),
    from: folderName.min(1),
    to: folderName,
  }),
] as const;

export interface FolderGroup<T> {
  /** Leer = Einträge ohne Ordner. */
  name: string;
  items: T[];
}

/** Nach Ordnern gruppieren: Ordner alphabetisch, Einträge ohne Ordner zuletzt; Reihenfolge darin bleibt. */
export function groupByFolder<T extends { folder: string }>(items: readonly T[]): FolderGroup<T>[] {
  const names = [...new Set(items.map((i) => i.folder))].sort(
    (a, b) => Number(!a) - Number(!b) || a.localeCompare(b, 'de', { numeric: true }),
  );
  return names.map((name) => ({ name, items: items.filter((i) => i.folder === name) }));
}
