import fs from 'node:fs';
import { animationFormat } from '@vtt/shared';
import { animationFile, assetPath, copyAssetFiles } from './assets';
import { dataDirOf, type Db } from './db';
import { assetRowsOf } from './exporter';
import { getAssetRow, type AssetRow } from './repo';

/** Dateien von woanders in ein Abenteuer holen; was es schon hat, wird wiederverwendet. */

export interface FileSource {
  has(id: string): boolean;
  /** Gleiche Datei samt bewegter Fassung wie `row`? */
  matches(id: string, row: AssetRow): Promise<boolean>;
  /** Neu ablegen, noch ohne Datenbank; null = gibt es nicht (mehr). */
  store(id: string, advId: string): Promise<AssetRow | null>;
}

export interface Files {
  /** Alte → neue Datei-ID. */
  ids: Map<string, string>;
  /** Neu abgelegt, noch ohne Datenbank. */
  added: AssetRow[];
}

/** Gleiche Datei samt bewegter Fassung? Übernommenes ist Byte für Byte kopiert. */
async function sameFile(dataDir: string, a: AssetRow, b: AssetRow): Promise<boolean> {
  const alike =
    a.kind === b.kind &&
    a.name === b.name &&
    a.width === b.width &&
    a.height === b.height &&
    animationFormat(a.id) === animationFormat(b.id);
  if (!alike) return false;
  const equal = async (x: string | null, y: string | null): Promise<boolean> => {
    if (!x || !y) return x === y;
    const files = [assetPath(dataDir, x), assetPath(dataDir, y)] as const;
    if (!files.every((f) => fs.existsSync(f))) return false;
    const [p, q] = await Promise.all(files.map((f) => fs.promises.readFile(f)));
    return p!.equals(q!);
  };
  return (await equal(a.file, b.file)) && equal(animationFile(a), animationFile(b));
}

/** Dateien aus anderen Abenteuern; die Herkunft hat der Aufrufer geprüft. */
export function adventureFiles(db: Db, sourceIds: ReadonlySet<string>): FileSource {
  const dataDir = dataDirOf(db);
  const find = (id: string): AssetRow | null => {
    const row = getAssetRow(db, id);
    // Gelöschte Dateien fehlen im neuen Abenteuer wie im alten.
    return row && sourceIds.has(row.adventureId) && fs.existsSync(assetPath(dataDir, row.file))
      ? row
      : null;
  };
  return {
    has: (id) => find(id) !== null,
    matches: async (id, row) => {
      const src = find(id);
      return !!src && sameFile(dataDir, src, row);
    },
    store: async (id, advId) => {
      const src = find(id);
      return src && copyAssetFiles(dataDir, src, advId);
    },
  };
}

/** Dateien bereitstellen. `files` füllt sich nach und nach, damit der Aufrufer aufräumen kann. */
export async function bringFiles(
  db: Db,
  advId: string,
  source: FileSource,
  ids: Iterable<string>,
  files: Files,
): Promise<void> {
  const own = assetRowsOf(db, advId);
  for (const id of new Set(ids)) {
    let known: AssetRow | null = null;
    for (const row of own) if (!known && (await source.matches(id, row))) known = row;
    if (!known) {
      known = await source.store(id, advId);
      if (known) files.added.push(known);
    }
    if (known) files.ids.set(id, known.id);
  }
}

export function dropFiles(db: Db, rows: readonly AssetRow[]): void {
  for (const row of rows)
    for (const rel of [row.file, row.thumb, animationFile(row)])
      if (rel) fs.rmSync(assetPath(dataDirOf(db), rel), { force: true });
}
