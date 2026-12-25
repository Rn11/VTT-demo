import { literal } from './refs';

/**
 * Bilder in Texten (#245): `![Beschreibung](bild:ID)`, nur aus der Bibliothek des Abenteuers. Andere
 * Adressen bleiben Text. Wer das Bild laden darf, entscheidet der Server (server/textImages.ts).
 */

export const IMAGE_ALT_MAX = 120;
/** So steht die Datei-ID im Text. */
export const IMAGE_SCHEME = 'bild:';
const IMAGE = `!\\[([^[\\]|\\n]{0,${IMAGE_ALT_MAX}})\\]\\(${IMAGE_SCHEME}([\\w~-]{1,64})\\)`;
const IMAGE_AT = new RegExp(IMAGE, 'y');

export interface TextImage {
  /** Länge samt Klammern. */
  length: number;
  id: string;
  alt: string;
}

export const hasImages = (text: string): boolean => text.includes(`](${IMAGE_SCHEME}`);

/** Bild genau ab Stelle `at`, sonst `null`. */
export function imageAt(text: string, at: number): TextImage | null {
  if (!text.startsWith('![', at)) return null;
  IMAGE_AT.lastIndex = at;
  const m = IMAGE_AT.exec(text);
  return m && { length: m[0].length, alt: m[1]!.trim(), id: m[2]! };
}

/** Beschreibung ohne Zeichen, die das Bild beendeten. */
export const imageAlt = (name: string): string =>
  name
    .replace(/[[\]|\s]+/g, ' ')
    .trim()
    .slice(0, IMAGE_ALT_MAX);

export const imageText = (id: string, name: string): string =>
  `![${imageAlt(name)}](${IMAGE_SCHEME}${id})`;

/** Datei-IDs aller Bilder im Text. */
export const imageIds = (text: string): string[] =>
  hasImages(text) ? [...text.matchAll(new RegExp(IMAGE, 'g'))].map((m) => m[2]!) : [];

/** Adresse jedes Bilds ersetzen; `null` lässt nur die Beschreibung stehen. */
export function replaceImages(text: string, urlOf: (id: string) => string | null): string {
  if (!hasImages(text)) return text;
  return text.replace(new RegExp(IMAGE, 'g'), (_raw, alt: string, id: string) => {
    const url = urlOf(id);
    return url === null ? literal(alt.trim()) : `![${alt}](${url})`;
  });
}

/** Andere ID einsetzen; `null` lässt nur die Beschreibung stehen. */
export const mapImages = (text: string, idOf: (id: string) => string | null): string =>
  replaceImages(text, (old) => {
    const id = idOf(old);
    return id === null ? null : `${IMAGE_SCHEME}${id}`;
  });

/** `mapImages` für alle Texte in verschachtelten Daten. */
export function mapImagesIn<T>(data: T, idOf: (id: string) => string | null): T {
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return mapImages(value, idOf);
    if (Array.isArray(value)) return value.map(walk);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
  };
  return walk(data) as T;
}
