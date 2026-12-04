import type { Scene } from './types';
import { seesInDark, type DarkSight } from './darkness';

/**
 * Erkundeter Nebel: Was die eigenen Figuren eines Spielers in der Dunkelheit einmal gesehen haben,
 * bleibt gedimmt sichtbar (nur Kartenbild, keine Figuren). Gespeichert je Spieler und Szene als
 * Bitfeld grober Zellen; der Server füllt es, der Client hellt dort die Dunkelheit etwas auf.
 */
export interface Explored {
  sceneId: string;
  /** Zellgröße in Kartenpixeln. */
  cell: number;
  cols: number;
  rows: number;
  /** Bitfeld (Zeile für Zeile, Bit i = Zelle i), Base64. */
  bits: string;
}

/** Zelle = Viertel-Feld; bei riesigen Karten gröber, damit das Bitfeld klein bleibt. */
const CELLS_PER_FIELD = 4;
/** Höchstens so viele Zellen je Kante. */
export const EXPLORED_MAX_EDGE = 400;
const CELL_MIN = 4;

type GridScene = Pick<Scene, 'id' | 'mapWidth' | 'mapHeight' | 'gridSize'>;

export function exploredGrid(scene: GridScene): Pick<Explored, 'cell' | 'cols' | 'rows'> {
  const cell = Math.max(
    CELL_MIN,
    Math.ceil(scene.gridSize / CELLS_PER_FIELD),
    Math.ceil(Math.max(scene.mapWidth, scene.mapHeight) / EXPLORED_MAX_EDGE),
  );
  return {
    cell,
    cols: Math.max(1, Math.ceil(scene.mapWidth / cell)),
    rows: Math.max(1, Math.ceil(scene.mapHeight / cell)),
  };
}

/** Passt das gespeicherte Bitfeld noch zur Szene (Kartengröße, Raster)? */
export function exploredFits(e: Explored, scene: GridScene): boolean {
  const g = exploredGrid(scene);
  return e.sceneId === scene.id && e.cell === g.cell && e.cols === g.cols && e.rows === g.rows;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function encodeBits(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63]! : '=';
    out += i + 2 < bytes.length ? B64[n & 63]! : '=';
  }
  return out;
}

/** Dekodiert in genau `size` Bytes (Ungültiges zählt als 0, zu Langes fällt weg). */
export function decodeBits(s: string, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let acc = 0;
  let nbits = 0;
  let o = 0;
  for (let i = 0; i < s.length && o < size; i++) {
    const v = B64.indexOf(s[i]!);
    if (v < 0) break;
    acc = ((acc << 6) | v) & 0xffffff;
    nbits += 6;
    if (nbits >= 8) {
      nbits -= 8;
      out[o++] = (acc >> nbits) & 0xff;
    }
  }
  return out;
}

const byteCount = (e: Pick<Explored, 'cols' | 'rows'>) => Math.ceil((e.cols * e.rows) / 8);

/** Bitfeld als Bytes (für schnelle Abfragen mehrerer Zellen). */
export const exploredBytes = (e: Explored): Uint8Array => decodeBits(e.bits, byteCount(e));

export const cellSet = (bytes: Uint8Array, i: number): boolean =>
  ((bytes[i >> 3] ?? 0) & (1 << (i & 7))) !== 0;

/** Liegt der Kartenpunkt in einer erkundeten Zelle? */
export function isExplored(e: Explored | null, x: number, y: number, bytes?: Uint8Array): boolean {
  if (!e) return false;
  const c = Math.floor(x / e.cell);
  const r = Math.floor(y / e.cell);
  if (c < 0 || r < 0 || c >= e.cols || r >= e.rows) return false;
  return cellSet(bytes ?? exploredBytes(e), r * e.cols + c);
}

/**
 * Trägt ein, was der Spieler jetzt sieht (Mitte jeder Zelle im Licht und in Sichtlinie).
 * Gibt ein neues Bitfeld zurück, wenn etwas dazukam, sonst `null`. Prüft nur Zellen in den
 * Lichtkreisen, das hält es auch bei großen Karten schnell.
 */
export function exploreSight(
  prev: Explored | null,
  scene: GridScene,
  sight: DarkSight,
): Explored | null {
  const g = exploredGrid(scene);
  const fits = prev !== null && exploredFits(prev, scene);
  const bytes = fits ? exploredBytes(prev) : new Uint8Array(byteCount(g));
  let changed = false;
  for (const a of sight.lit) {
    const c0 = Math.max(0, Math.floor((a.x - a.r) / g.cell));
    const c1 = Math.min(g.cols - 1, Math.floor((a.x + a.r) / g.cell));
    const r0 = Math.max(0, Math.floor((a.y - a.r) / g.cell));
    const r1 = Math.min(g.rows - 1, Math.floor((a.y + a.r) / g.cell));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const i = r * g.cols + c;
        if (cellSet(bytes, i)) continue;
        if (!seesInDark(sight, (c + 0.5) * g.cell, (r + 0.5) * g.cell)) continue;
        bytes[i >> 3] = bytes[i >> 3]! | (1 << (i & 7));
        changed = true;
      }
  }
  if (!changed) return null;
  return { sceneId: scene.id, ...g, bits: encodeBits(bytes) };
}

/** Kurzer Schlüssel (für Bild-URLs und Neuzeichnen). */
export function exploredKey(e: Explored | null): string {
  if (!e) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < e.bits.length; i++) h = Math.imul(h ^ e.bits.charCodeAt(i), 0x01000193);
  return `e${(h >>> 0).toString(36)}`;
}
