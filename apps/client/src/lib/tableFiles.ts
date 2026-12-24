import { GRID_SIZE_MAX, GRID_SIZE_MIN, PDF_MIME, type GridPlacement } from '@vtt/shared';

/** Endungen von Universal-VTT-Dateien (Dungeondraft, Dungeon Alchemist, DungeonFog u. a.). */
export const UVTT_ACCEPT = '.dd2vtt,.uvtt,.df2vtt,.json';
const UVTT_NAME = /\.(dd2vtt|uvtt|df2vtt|json)$/i;
const IMAGE_NAME = /\.(png|jpe?g|webp|gif|avif|webm|mp4)$/i;

/** Texte zum Einlesen (#234); im ZIP stecken Markdown-Dateien. */
export const TEXT_ACCEPT = '.md,.markdown,.txt,.zip';
const TEXT_NAME = /\.(md|markdown|txt|zip)$/i;

export type TableFileKind = 'uvtt' | 'image' | 'pdf' | 'text' | 'other';

/** Was eine auf den Tisch gezogene Datei ist; manche Systeme melden den Dateityp leer. */
export function tableFileKind(file: Pick<File, 'name' | 'type'>): TableFileKind {
  if (UVTT_NAME.test(file.name)) return 'uvtt';
  if (TEXT_NAME.test(file.name)) return 'text';
  if (file.type === PDF_MIME || /\.pdf$/i.test(file.name)) return 'pdf';
  if (/^(image\/|video\/(webm|mp4)$)/.test(file.type)) return 'image';
  return !file.type && IMAGE_NAME.test(file.name) ? 'image' : 'other';
}

/** „Karte 2“ vor „Karte 10“. */
export const byFileName = (a: Pick<File, 'name'>, b: Pick<File, 'name'>): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

const NAME_MAX = 80;
/** „30x20“, auch „30 × 20“ und als Bildmaß „4200x2800“ (dann passt es nicht als Feldzahl). */
const DIMENSIONS = /(?<![\d.,])(\d{1,5})\s*[x×]\s*(\d{1,5})(?!\d)(?:\s*(ft|px)(?![a-z]))?/gi;
/** „140px“ oder „[70ppi]“: Pixel je Feld. „dpi“ meint meist den Druck und zählt nicht. */
const PIXELS = /(?<![\d.,x×])(\d{2,3})\s*(?:px|ppi|pps)(?![a-z])/gi;
/** Weniger Felder je Seite nennt niemand im Dateinamen, das ist eher „Raum 1x1“. */
const MIN_CELLS = 4;
/** So weit (Anteil) dürfen die Felder von einem Quadrat abweichen (beschnittene Ränder). */
const SQUARE_TOLERANCE = 0.04;

export interface MapFileName {
  /** Lesbarer Name ohne Endung und Rasterangabe. */
  name: string;
  /** Mögliche Feldzahlen (Breite, Höhe). */
  cells: [number, number][];
  /** Pixel je Feld, falls genannt. */
  pixels: number | null;
}

/** Name und Rasterangaben aus einem Dateinamen wie „Alte_Mühle_[30x20].jpg“. */
export function readMapName(fileName: string): MapFileName {
  const base = fileName.replace(/\.[^.]+$/, '');
  const cells = [...base.matchAll(DIMENSIONS)]
    .filter((m) => !m[3])
    .map((m): [number, number] => [Number(m[1]), Number(m[2])])
    .filter(([w, h]) => w >= MIN_CELLS && h >= MIN_CELLS);
  const pixels = [...base.matchAll(PIXELS)][0]?.[1];
  const tidy = (text: string) =>
    text
      .replace(/[([{][\s_-]*[)\]}]/g, ' ')
      .replace(/_+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–,.]+|[\s\-–,.]+$/g, '');
  const name = tidy(base.replace(DIMENSIONS, ' ').replace(PIXELS, ' ')) || tidy(base);
  return { name: name.slice(0, NAME_MAX).trim(), cells, pixels: pixels ? Number(pixels) : null };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const usable = (size: number) => size >= GRID_SIZE_MIN && size <= GRID_SIZE_MAX;

/** Raster aus den Angaben im Dateinamen; null = keine Angabe passt zu diesem Bild. */
export function gridFromName(
  { cells, pixels }: Pick<MapFileName, 'cells' | 'pixels'>,
  image: { width: number; height: number },
): GridPlacement | null {
  const at = (size: number): GridPlacement => ({
    gridSize: round2(size),
    gridOffsetX: 0,
    gridOffsetY: 0,
  });
  // Erst wie geschrieben, dann hochkant (gedrehte Fassung derselben Karte).
  for (const [a, b] of [...cells, ...cells.map(([w, h]): [number, number] => [h, w])]) {
    const x = image.width / a;
    const y = image.height / b;
    if (Math.abs(x / y - 1) <= SQUARE_TOLERANCE && usable((x + y) / 2)) return at((x + y) / 2);
  }
  return pixels && usable(pixels) ? at(pixels) : null;
}
