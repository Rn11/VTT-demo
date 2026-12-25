import { IMAGE_SCHEME, imageIds, mapImages, type TextEntry } from '@vtt/shared';
import { ApiError } from './api';

/** Bilder aus einem eingelesenen ZIP (#245): im Text finden, danach hochladen und einsetzen. */

export interface ZipImage {
  /** Platzhalter im Text, bis die Datei hochgeladen ist und ihre ID hat. */
  key: string;
  /** Aus welchem ZIP: Pfade gelten nur darin. */
  zip: number;
  path: string;
  load: () => File;
}

/** Was der Server als Bild annimmt. */
export const ZIP_IMAGE_NAME = /\.(png|jpe?g|webp|gif|avif)$/i;
/** Wie der Server je Bild. */
export const ZIP_IMAGE_MAX_BYTES = 30 * 1024 * 1024;
/** Bilder je Vorgang. */
export const ZIP_IMAGES_MAX = 200;

const KEY = 'zip-';
/** Mindestens so lang wie die längste Datei-ID: Mit der echten wird kein Text zu lang. */
export const imageKey = (n: number): string => `${KEY}${String(n).padStart(28, '0')}`;
export const isImageKey = (url: string): boolean => url.startsWith(`${IMAGE_SCHEME}${KEY}`);

const lower = (path: string) => path.normalize('NFC').toLowerCase();

/** Pfad ab `dirs`; führt er aus dem ZIP hinaus, zählt der Rest ab der Wurzel. */
function joined(dirs: readonly string[], target: string): string {
  const out = [...dirs];
  for (const part of target.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

/**
 * Bild zu einer Angabe im Text: neben der Datei, ab der Wurzel, sonst (wie Obsidian) die Datei
 * dieses Namens irgendwo im ZIP.
 */
export function findImage(
  images: readonly ZipImage[],
  from: { zip: number | null; dirs: readonly string[] },
): (target: string) => string | null {
  const own = images.filter((i) => i.zip === from.zip);
  if (own.length === 0) return () => null;
  const byPath = new Map(own.map((i) => [lower(i.path), i.key]));
  const find = (target: string): string | null => {
    const path = lower(target.replace(/\\/g, '/'));
    const exact =
      byPath.get(lower(joined(from.dirs, path))) ?? byPath.get(lower(joined([], path))) ?? null;
    if (exact) return exact;
    const tail = `/${joined([], path)}`;
    return own.find((i) => `/${lower(i.path)}`.endsWith(tail))?.key ?? null;
  };
  // Hinter `#` steht meist eine Stelle im Bild, es kann aber auch im Dateinamen stehen.
  return (target) => find(target) ?? find(target.replace(/[#?^].*$/, ''));
}

/** Schlüssel aller Bilder, die in den Einträgen stehen. */
export const usedImages = (entries: readonly TextEntry[]): string[] => [
  ...new Set(entries.flatMap((e) => imageIds(e.body))),
];

const TOO_MANY = 429;
const TOO_MANY_PAUSE_MS = 5000;
const TOO_MANY_TRIES = 15;
/** Diese Datei nimmt der Server nicht: unlesbar, zu groß, falsche Art. */
const BAD_FILE: readonly number[] = [400, 413, 415];

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Beschädigt oder unbekannt gepackt: null, die übrigen Bilder kommen trotzdem mit. */
function unpacked(image: ZipImage): File | null {
  try {
    return image.load();
  } catch (e) {
    console.error('image unreadable', image.path, e);
    return null;
  }
}

async function uploadOne(
  file: File,
  upload: (file: File) => Promise<{ id: string }>,
  wait: (ms: number) => Promise<void>,
  stopped: () => boolean,
): Promise<string | null> {
  for (let tries = 1; ; tries++) {
    try {
      return (await upload(file)).id;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (BAD_FILE.includes(e.status)) return null;
      // Viele Bilder am Stück erreichen das Limit des Servers je Minute.
      if (e.status !== TOO_MANY || tries >= TOO_MANY_TRIES || stopped()) throw e;
      await wait(TOO_MANY_PAUSE_MS);
    }
  }
}

/**
 * Gebrauchte Bilder nacheinander hochladen. `done` (Schlüssel → Datei-ID, null = geht nicht) füllt
 * sich dabei: Ein zweiter Versuch lädt nichts doppelt hoch.
 */
export async function uploadImages(
  images: readonly ZipImage[],
  done: Map<string, string | null>,
  upload: (file: File) => Promise<{ id: string }>,
  onProgress: (n: number) => void,
  /** Abgebrochen: nichts Weiteres mehr hochladen. */
  stopped: () => boolean = () => false,
  wait = pause,
): Promise<void> {
  for (const [i, image] of images.entries()) {
    if (stopped()) return;
    onProgress(i + 1);
    if (done.has(image.key)) continue;
    const file = unpacked(image);
    done.set(image.key, file && (await uploadOne(file, upload, wait, stopped)));
  }
}

/** Platzhalter durch Datei-IDs ersetzen; was fehlt, wird zur Beschreibung. */
export const withImageIds = (
  entries: readonly TextEntry[],
  done: ReadonlyMap<string, string | null>,
): TextEntry[] =>
  entries.map((e) => ({ ...e, body: mapImages(e.body, (key) => done.get(key) ?? null) }));
