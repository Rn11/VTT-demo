import { strToU8, unzipSync, zipSync } from 'fflate';
import { replaceImages, type Note } from '@vtt/shared';
import type { NoteImages } from './noteImages';
import { ZIP_IMAGE_MAX_BYTES, ZIP_IMAGE_NAME, imageKey, type ZipImage } from './zipImages';

/** Markdown-Dateien und ZIPs lesen (alles im Browser) und Notizen wieder als solche sichern. */

const TEXT_NAME = /\.(md|markdown|txt)$/i;
const ZIP_NAME = /\.zip$/i;

/** ZIP-Dateien darüber (viele Bilder darin) liest der Browser nicht ein. */
export const ZIP_MAX_BYTES = 200 * 1024 * 1024;
/** Eine einzelne Textdatei. */
export const TEXT_FILE_MAX_BYTES = 1024 * 1024;
/** Alle Texte zusammen: Auswählen lässt sich danach noch, übertragen wird höchstens `TEXT_IMPORT_BYTES`. */
export const TEXTS_MAX_BYTES = 16 * 1024 * 1024;
export const TEXTS_MAX = 5000;

export interface TextFile {
  /** Eindeutig je Lesevorgang. */
  id: string;
  /** Ordner darüber. */
  dirs: string[];
  /** Dateiname ohne Endung. */
  name: string;
  text: string;
  /** Nummer des ZIPs, aus dem die Datei stammt; null = einzeln. */
  zip: number | null;
}

export type TextProblem = 'zipTooBig' | 'zipBroken' | 'textTooBig' | 'textBinary' | 'tooMuch';

export interface TextRead {
  files: TextFile[];
  problems: { name: string; problem: TextProblem }[];
  /** Bilder in ZIPs; welche gebraucht werden, zeigt sich beim Umwandeln. */
  images: ZipImage[];
  /** Anderes in ZIPs. */
  ignored: number;
}

/** UTF-8, sonst die alte Windows-Kodierung; null = kein Text. */
export function decodeText(bytes: Uint8Array): string | null {
  const text = (() => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  })();
  return text.includes('\0') ? null : text.replace(/\r\n?/g, '\n');
}

/** Ohne UTF-8-Marke im ZIP (Finder auf dem Mac) liest fflate jedes Byte einzeln: „MÃ¼ller“. */
export function zipPath(name: string): string {
  const path = name.replace(/\\/g, '/');
  const codes = Array.from(path, (c) => c.charCodeAt(0));
  if (codes.every((c) => c < 0x80) || codes.some((c) => c > 0xff)) return path;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(codes));
  } catch {
    return path; // war schon richtig gelesen
  }
}

interface RawText {
  path: string;
  bytes: Uint8Array;
  zip: number | null;
}

/** Verwaltungsordner (`.obsidian`, `.trash`, `__MACOSX`). */
const isInternal = (path: string): boolean =>
  path.split('/').some((p) => p.startsWith('.') || p === '__MACOSX');

const imageMime = (path: string): string =>
  `image/${path.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg')}`;

/** Ein Bild erst entpacken, wenn es gebraucht wird. */
function unpackImage(zip: Uint8Array, name: string, path: string): File {
  const bytes = unzipSync(zip, { filter: (f) => f.name === name })[name] ?? new Uint8Array();
  return new File([new Uint8Array(bytes)], path.split('/').pop()!, { type: imageMime(path) });
}

/** ZIP entpacken: nur Texte, und deren Größe laut Verzeichnis vor dem Entpacken geprüft. */
function readZip(zip: Uint8Array, zipName: string, zipNo: number, into: TextRead): RawText[] {
  let total = 0;
  let count = 0;
  const problems: TextRead['problems'] = [];
  const images: { name: string; path: string }[] = [];
  let ignored = 0;
  const entries = unzipSync(zip, {
    filter: ({ name, size, originalSize }) => {
      const path = zipPath(name);
      // Ungepackt Abgelegtes entsteht in der Größe `size`, gleich was als Ursprung angegeben ist.
      const bytes = Math.max(size, originalSize);
      if (path.endsWith('/') || isInternal(path)) return false;
      if (ZIP_IMAGE_NAME.test(path) && bytes <= ZIP_IMAGE_MAX_BYTES) {
        images.push({ name, path: path.normalize('NFC') });
        return false;
      }
      if (!TEXT_NAME.test(path)) {
        ignored += 1;
        return false;
      }
      if (bytes > TEXT_FILE_MAX_BYTES) {
        problems.push({ name: path, problem: 'textTooBig' });
        return false;
      }
      total += bytes;
      count += 1;
      return total <= TEXTS_MAX_BYTES && count <= TEXTS_MAX;
    },
  });
  if (total > TEXTS_MAX_BYTES || count > TEXTS_MAX)
    problems.push({ name: zipName, problem: 'tooMuch' });
  into.problems.push(...problems);
  into.ignored += ignored;
  // Ganzer Ordner gepackt: Der oberste heißt wie die Datei und ordnet nichts.
  const root = `${zipName.replace(ZIP_NAME, '').replace(/ \(\d+\)$/, '')}/`;
  const raw = Object.entries(entries).map(([name, bytes]) => ({
    path: zipPath(name),
    bytes,
    zip: zipNo,
  }));
  const wrapped = raw.every((r) => r.path.startsWith(root));
  const inside = (path: string) =>
    wrapped && path.startsWith(root) ? path.slice(root.length) : path;
  for (const { name, path } of images)
    into.images.push({
      key: imageKey(into.images.length),
      zip: zipNo,
      path: inside(path),
      load: () => unpackImage(zip, name, path),
    });
  return raw.map((r) => ({ ...r, path: inside(r.path) }));
}

export async function readTextFiles(list: readonly File[]): Promise<TextRead> {
  const out: TextRead = { files: [], problems: [], images: [], ignored: 0 };
  const raw: RawText[] = [];
  for (const [no, file] of list.entries()) {
    const zip = ZIP_NAME.test(file.name);
    if (file.size > (zip ? ZIP_MAX_BYTES : TEXT_FILE_MAX_BYTES)) {
      out.problems.push({ name: file.name, problem: zip ? 'zipTooBig' : 'textTooBig' });
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!zip) {
      raw.push({ path: file.name, bytes, zip: null });
      continue;
    }
    try {
      raw.push(...readZip(bytes, file.name, no, out));
    } catch (e) {
      console.error('zip unreadable', e);
      out.problems.push({ name: file.name, problem: 'zipBroken' });
    }
  }
  let total = 0;
  for (const { path, bytes, zip } of raw) {
    total += bytes.length;
    if (total > TEXTS_MAX_BYTES || out.files.length >= TEXTS_MAX) {
      out.problems.push({ name: path, problem: 'tooMuch' });
      break;
    }
    const text = decodeText(bytes);
    if (text === null) {
      out.problems.push({ name: path, problem: 'textBinary' });
      continue;
    }
    // macOS schreibt Umlaute in Dateinamen zerlegt.
    const parts = path.normalize('NFC').split('/').filter(Boolean);
    const name = parts.pop()!.replace(TEXT_NAME, '');
    out.files.push({ id: String(out.files.length), dirs: parts, name, text, zip });
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  out.files.sort(
    (a, b) =>
      collator.compare(a.dirs.join('/'), b.dirs.join('/')) || collator.compare(a.name, b.name),
  );
  return out;
}

// ---------- Rückweg: Notizen als Markdown ----------

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const FILE_NAME_MAX = 100;

/** Name für Windows, macOS und Linux; nie ein Pfad oder eine versteckte Datei. */
export function fileName(title: string): string {
  // Nach Zeichen kürzen: Ein halbes Emoji ließe sich nicht als Adresse schreiben.
  const name = Array.from(title)
    .slice(0, FILE_NAME_MAX)
    .join('')
    // eslint-disable-next-line no-control-regex -- Steuerzeichen sind in Dateinamen verboten
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return !name || RESERVED.test(name) ? `${name}_` : name;
}

/** Pfad als Adresse in Markdown: ohne Leerzeichen und Klammern. */
const asUrl = (path: string): string =>
  encodeURI(path).replace(/[()#?]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

const NO_IMAGES: NoteImages = new Map();

/** Pfad → Inhalt. Weicht der Dateiname vom Titel ab, steht der Titel im Kopf der Datei. */
export function notesAsMarkdown(
  notes: readonly Note[],
  images: NoteImages = NO_IMAGES,
): Record<string, string> {
  const urlOf = (id: string) => {
    const image = images.get(id);
    return image ? asUrl(image.path) : null;
  };
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  const byTitle = [...notes].sort(
    (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  );
  for (const note of byTitle) {
    const dir = note.folder
      .split(' / ')
      .filter((d) => d.trim())
      .map((d) => `${fileName(d)}/`)
      .join('');
    const base = fileName(note.title);
    let name = base;
    for (let n = 2; taken.has(`${dir}${name}`.toLowerCase()); n++) name = `${base} (${n})`;
    taken.add(`${dir}${name}`.toLowerCase());
    const head = name === note.title ? '' : `---\ntitle: ${JSON.stringify(note.title)}\n---\n\n`;
    out[`${dir}${name}.md`] = `${head}${replaceImages(note.body, urlOf)}\n`;
  }
  return out;
}

export const notesZip = (
  notes: readonly Note[],
  images: NoteImages = NO_IMAGES,
): Uint8Array<ArrayBuffer> =>
  new Uint8Array(
    zipSync({
      ...Object.fromEntries(
        Object.entries(notesAsMarkdown(notes, images)).map(([path, text]) => [path, strToU8(text)]),
      ),
      // Bilder sind schon gepackt.
      ...Object.fromEntries(
        [...images.values()].map(({ path, bytes }) => [path, [bytes, { level: 0 as const }]]),
      ),
    }),
  );
