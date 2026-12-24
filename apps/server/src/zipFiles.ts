import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, type Zippable } from 'fflate';
import { CodedError } from '@vtt/shared';
import { animationFile, assetPath, pdfPageFile, sniffAnimation, writeImageFiles } from './assets';
import { newId } from './db';
import type { AssetRow } from './repo';

/** Dateien eines Abenteuers in ZIP-Archive packen und wieder lesen (Export, eigenes Material). */

export class ImportError extends CodedError {}

export type ZipEntries = Readonly<Record<string, Uint8Array>>;

/** Grenzen beim Entpacken: je Datei (größte erlaubte Audiodatei + Puffer) und insgesamt. */
const IMPORT_MAX_ENTRY = 64 * 1024 * 1024;
// Bilder/Audio packen kaum: knapp über der Upload-Grenze (500 MB) reicht für echte Exporte.
const IMPORT_MAX_UNPACKED = 600 * 1024 * 1024;

export function safeUnzip(zip: Uint8Array): ZipEntries {
  let entries: ZipEntries;
  let unpacked = 0;
  let tooLarge = false;
  try {
    // Größen aus dem Inhaltsverzeichnis prüfen, bevor etwas entpackt wird (ZIP-Bomben).
    entries = unzipSync(zip, {
      filter: (f) => {
        // Unkomprimiert gespeicherte Dateien kopiert fflate nach `size`, egal was `originalSize` sagt.
        const size = Math.max(f.originalSize, f.size);
        unpacked += size;
        if (size > IMPORT_MAX_ENTRY || unpacked > IMPORT_MAX_UNPACKED) tooLarge = true;
        return !tooLarge;
      },
    });
  } catch {
    throw new ImportError('importNotZip');
  }
  if (tooLarge) throw new ImportError('importTooLarge');
  return entries;
}

/** Inhalt einer Datei im Archiv; Namen kommen aus fremdem JSON („__proto__“). */
export const zipEntry = (entries: ZipEntries, name: string | undefined): Buffer | undefined => {
  if (!name || !Object.hasOwn(entries, name)) return undefined;
  const e = entries[name]!;
  return Buffer.from(e.buffer, e.byteOffset, e.byteLength);
};

export interface PackedAsset {
  id: string;
  kind: AssetRow['kind'];
  name: string;
  mime: string;
  file: string;
  animation?: string;
  cover?: string;
  tags?: string[];
}

/** Datei samt bewegter Fassung bzw. Seite 1 ins Archiv legen; null = fehlt auf der Platte. */
export function packAsset(files: Zippable, dataDir: string, a: AssetRow): PackedAsset | null {
  const present = (rel: string | null) =>
    rel && fs.existsSync(assetPath(dataDir, rel)) ? rel : null;
  // Schon gepackt (WebP, MP3): nur ablegen.
  const put = (name: string, rel: string) => {
    files[name] = [fs.readFileSync(assetPath(dataDir, rel)), { level: 0 }];
    return name;
  };
  if (!present(a.file)) return null;
  // Fehlt die bewegte Datei, geht wenigstens das Standbild mit.
  const moving = present(animationFile(a));
  const cover = a.kind === 'pdf' ? present(pdfPageFile(a, 1)) : null;
  return {
    ...{ id: a.id, kind: a.kind, name: a.name, mime: a.mime },
    file: put(`files/${a.id}${path.extname(a.file)}`, a.file),
    ...(moving && { animation: put(`files/${path.basename(moving)}`, moving) }),
    ...(cover && { cover: put(`files/${path.basename(cover)}`, cover) }),
    ...(a.tags.length > 0 && { tags: a.tags }),
  };
}

/** Bild aus dem Archiv neu umwandeln und ablegen, noch ohne Datenbank; null = fehlt im Archiv. */
export async function unpackImage(
  dataDir: string,
  adventureId: string,
  entries: ZipEntries,
  a: Pick<PackedAsset, 'name' | 'file' | 'animation' | 'tags'>,
): Promise<AssetRow | null> {
  const still = zipEntry(entries, a.file);
  if (!still) return null;
  const data = zipEntry(entries, a.animation);
  const format = data ? await sniffAnimation(data) : null;
  return writeImageFiles(dataDir, {
    ...{ adventureId, id: newId(), name: a.name, still },
    animation: data && format ? { format, data } : null,
    ...(a.tags && { tags: a.tags }),
  });
}
