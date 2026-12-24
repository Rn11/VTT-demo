import { strToU8, unzipSync, zipSync } from 'fflate';
import type { Note } from '@vtt/shared';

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
}

export type TextProblem = 'zipTooBig' | 'zipBroken' | 'textTooBig' | 'textBinary' | 'tooMuch';

export interface TextRead {
  files: TextFile[];
  problems: { name: string; problem: TextProblem }[];
  /** Bilder und anderes in ZIPs. */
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
}

/** Verwaltungsordner (`.obsidian`, `.trash`, `__MACOSX`). */
const isInternal = (path: string): boolean =>
  path.split('/').some((p) => p.startsWith('.') || p === '__MACOSX');

/** ZIP entpacken: nur Texte, und deren Größe laut Verzeichnis vor dem Entpacken geprüft. */
function readZip(zip: Uint8Array, zipName: string, into: TextRead): RawText[] {
  let total = 0;
  let count = 0;
  const problems: TextRead['problems'] = [];
  let ignored = 0;
  const entries = unzipSync(zip, {
    filter: ({ name, size, originalSize }) => {
      const path = zipPath(name);
      // Ungepackt Abgelegtes entsteht in der Größe `size`, gleich was als Ursprung angegeben ist.
      const bytes = Math.max(size, originalSize);
      if (path.endsWith('/') || isInternal(path)) return false;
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
  }));
  return raw.every((r) => r.path.startsWith(root))
    ? raw.map((r) => ({ ...r, path: r.path.slice(root.length) }))
    : raw;
}

export async function readTextFiles(list: readonly File[]): Promise<TextRead> {
  const out: TextRead = { files: [], problems: [], ignored: 0 };
  const raw: RawText[] = [];
  for (const file of list) {
    const zip = ZIP_NAME.test(file.name);
    if (file.size > (zip ? ZIP_MAX_BYTES : TEXT_FILE_MAX_BYTES)) {
      out.problems.push({ name: file.name, problem: zip ? 'zipTooBig' : 'textTooBig' });
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!zip) {
      raw.push({ path: file.name, bytes });
      continue;
    }
    try {
      raw.push(...readZip(bytes, file.name, out));
    } catch (e) {
      console.error('zip unreadable', e);
      out.problems.push({ name: file.name, problem: 'zipBroken' });
    }
  }
  let total = 0;
  for (const { path, bytes } of raw) {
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
    out.files.push({ id: String(out.files.length), dirs: parts, name, text });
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
function fileName(title: string): string {
  const name = title
    // eslint-disable-next-line no-control-regex -- Steuerzeichen sind in Dateinamen verboten
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .slice(0, FILE_NAME_MAX)
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return !name || RESERVED.test(name) ? `${name}_` : name;
}

/** Pfad → Inhalt. Weicht der Dateiname vom Titel ab, steht der Titel im Kopf der Datei. */
export function notesAsMarkdown(notes: readonly Note[]): Record<string, string> {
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
    out[`${dir}${name}.md`] = `${head}${note.body}\n`;
  }
  return out;
}

export const notesZip = (notes: readonly Note[]): Uint8Array<ArrayBuffer> =>
  new Uint8Array(
    zipSync(
      Object.fromEntries(
        Object.entries(notesAsMarkdown(notes)).map(([path, text]) => [path, strToU8(text)]),
      ),
    ),
  );
