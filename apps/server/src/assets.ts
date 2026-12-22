import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  animationFormat,
  CodedError,
  withAnimation,
  type AnimationFormat,
  type Asset,
} from '@vtt/shared';
import { removeSoundTiles } from './audio';
import type { Db } from './db';
import { newId } from './db';
import { cleanSceneMood } from './sceneMood';
import { toAsset, toRollTable, type AssetRow } from './repo';

export class AssetError extends CodedError {}

export const MAX_IMAGE_EDGE = 8192;
const THUMB_EDGE = 256;

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
const AUDIO_MIMES: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
};

const VIDEO_MIMES = new Set(['video/webm', 'video/mp4']);
export const isVideoMime = (mime: string) => VIDEO_MIMES.has(mime);

/** Videos zählen als Bild: gespeichert wird ihr Standbild samt bewegter Fassung. */
export function assetKindForMime(mime: string): 'image' | 'audio' | null {
  if (IMAGE_MIMES.has(mime) || isVideoMime(mime)) return 'image';
  if (mime in AUDIO_MIMES) return 'audio';
  return null;
}

export const uploadsDir = (dataDir: string) => path.join(dataDir, 'uploads');
const advDir = (dataDir: string, adventureId: string) =>
  path.join(uploadsDir(dataDir), adventureId);

/** Pfad relativ zu `uploads/`. */
export const assetPath = (dataDir: string, rel: string) => path.join(uploadsDir(dataDir), rel);

function cleanName(name: string): string {
  const base = path.basename(name).replace(/\.[^.]+$/, '');
  // Steuerzeichen entfernen
  const printable = [...base].filter((ch) => ch.charCodeAt(0) >= 32).join('');
  return (printable.trim() || 'Datei').slice(0, 120);
}

export interface ImageResult {
  data: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

/** Größtes angenommenes Bild (150 Megapixel, z. B. 14 000 × 10 700): begrenzt den Arbeitsspeicher beim Umwandeln. */
const MAX_INPUT_PIXELS = 150_000_000;

/** Wandelt ein Bild in WebP um (dreht nach EXIF, verkleinert auf max. 8192 px Kantenlänge). */
export async function processImage(input: Buffer): Promise<ImageResult> {
  try {
    // Kein clone(): eine nie ausgeführte Ursprungs-Pipeline hält libvips-Speicher fest,
    // nach wenigen Bildern scheiterte jede Umwandlung mit „Out of memory“.
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({
        width: MAX_IMAGE_EDGE,
        height: MAX_IMAGE_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await sharp(data)
      .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside' })
      .webp({ quality: 75 })
      .toBuffer();
    return { data, thumb, width: info.width, height: info.height };
  } catch {
    throw new AssetError('imageUnreadable');
  }
}

/** AVIF/HEIF nutzen denselben Container wie MP4, sind aber Bilder. */
const IMAGE_BRANDS = /^(avi|mif|msf|he)/;
const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

/** Erkennt bewegte Bilder am Inhalt (nicht am gemeldeten Typ); null = Standbild oder unbekannt. */
export async function sniffAnimation(buf: Buffer): Promise<AnimationFormat | null> {
  if (buf.subarray(0, 4).equals(WEBM_MAGIC)) return 'webm';
  if (buf.toString('latin1', 4, 8) === 'ftyp') {
    return IMAGE_BRANDS.test(buf.toString('latin1', 8, 12)) ? null : 'mp4';
  }
  try {
    const { format, pages = 1 } = await sharp(buf).metadata();
    return pages > 1 && (format === 'webp' || format === 'gif') ? format : null;
  } catch {
    return null; // unlesbar: meldet processImage
  }
}

/** Bewegte Fassung einer Datei, relativ zu `uploads/`; null bei Standbildern. */
export function animationFile(row: Pick<AssetRow, 'id' | 'adventureId'>): string | null {
  const format = animationFormat(row.id);
  return format ? `${row.adventureId}/${row.id}.anim.${format}` : null;
}

export interface ImageFiles {
  adventureId: string;
  /** Neue ID ohne Format-Anhang. */
  id: string;
  name: string;
  /** Standbild, aus dem Bild und Vorschau entstehen. */
  still: Buffer;
  animation: { format: AnimationFormat; data: Buffer } | null;
}

/** Schreibt Standbild, Vorschau und ggf. die bewegte Fassung; liefert die Zeile für die Datenbank. */
export async function writeImageFiles(dataDir: string, input: ImageFiles): Promise<AssetRow> {
  const { adventureId, animation } = input;
  const img = await processImage(input.still);
  const id = withAnimation(input.id, animation?.format ?? null);
  const row: AssetRow = {
    id,
    adventureId,
    kind: 'image',
    name: input.name,
    mime: 'image/webp',
    file: `${adventureId}/${id}.webp`,
    thumb: `${adventureId}/${id}.thumb.webp`,
    width: img.width,
    height: img.height,
  };
  fs.writeFileSync(assetPath(dataDir, row.file), img.data);
  fs.writeFileSync(assetPath(dataDir, row.thumb!), img.thumb);
  const moving = animationFile(row);
  if (moving && animation) fs.writeFileSync(assetPath(dataDir, moving), animation.data);
  return row;
}

export interface StoreInput {
  adventureId: string;
  name: string;
  mime: string;
  buffer: Buffer;
  /** Standbild eines Videos (der Server kann Videos nicht dekodieren, der Browser liefert es mit). */
  poster?: Buffer;
}

export async function storeAsset(db: Db, dataDir: string, input: StoreInput): Promise<AssetRow> {
  const kind = assetKindForMime(input.mime);
  if (!kind) throw new AssetError('unsupportedFileType');
  const id = newId(16);
  const dir = advDir(dataDir, input.adventureId);
  fs.mkdirSync(dir, { recursive: true });

  let row: AssetRow;
  if (kind === 'image') {
    const format = await sniffAnimation(input.buffer);
    const video = format === 'webm' || format === 'mp4';
    if (video !== isVideoMime(input.mime) || (video && !input.poster))
      throw new AssetError('videoUnreadable');
    row = await writeImageFiles(dataDir, {
      adventureId: input.adventureId,
      id,
      name: cleanName(input.name),
      still: video ? input.poster! : input.buffer,
      animation: format && { format, data: input.buffer },
    });
  } else {
    const file = `${input.adventureId}/${id}.${AUDIO_MIMES[input.mime]}`;
    fs.writeFileSync(assetPath(dataDir, file), input.buffer);
    row = {
      id,
      adventureId: input.adventureId,
      kind,
      name: cleanName(input.name),
      mime: input.mime,
      file,
      thumb: null,
      width: null,
      height: null,
    };
  }
  insertAssetRow(db, row);
  return row;
}

export function insertAssetRow(db: Db, row: AssetRow): void {
  db.prepare(
    'INSERT INTO assets (id, adventure_id, kind, name, mime, file, thumb, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    row.id,
    row.adventureId,
    row.kind,
    row.name,
    row.mime,
    row.file,
    row.thumb,
    row.width,
    row.height,
    Date.now(),
  );
}

/** Kopiert eine Datei (samt Vorschaubild und bewegter Fassung) auf der Platte; ohne Datenbank. */
export async function copyAssetFiles(
  dataDir: string,
  src: AssetRow,
  adventureId: string,
): Promise<AssetRow> {
  const id = withAnimation(newId(16), animationFormat(src.id));
  fs.mkdirSync(advDir(dataDir, adventureId), { recursive: true });
  const target = async (rel: string, suffix: string) => {
    const file = `${adventureId}/${id}${suffix}${path.extname(rel)}`;
    await fs.promises.copyFile(assetPath(dataDir, rel), assetPath(dataDir, file));
    return file;
  };
  // Fehlt nur die Vorschau (z. B. nach Teil-Wiederherstellung), zählt das Bild selbst.
  const thumb = src.thumb && fs.existsSync(assetPath(dataDir, src.thumb)) ? src.thumb : null;
  const row: AssetRow = {
    ...src,
    id,
    adventureId,
    file: await target(src.file, ''),
    thumb: thumb ? await target(thumb, '.thumb') : null,
  };
  const [from, to] = [animationFile(src), animationFile(row)];
  if (from && to && fs.existsSync(assetPath(dataDir, from)))
    await fs.promises.copyFile(assetPath(dataDir, from), assetPath(dataDir, to));
  return row;
}

/** Kopiert eine Datei in ein anderes Abenteuer. */
export async function copyAsset(
  db: Db,
  dataDir: string,
  src: AssetRow,
  adventureId: string,
): Promise<AssetRow> {
  const row = await copyAssetFiles(dataDir, src, adventureId);
  insertAssetRow(db, row);
  return row;
}

/** Nimmt ein gelöschtes Bild aus den Zufallstabellen. */
function removeTableImage(db: Db, adventureId: string, assetId: string): void {
  const tables = db
    .prepare('SELECT * FROM roll_tables WHERE adventure_id = ? AND instr(images, ?) > 0')
    .all(adventureId, assetId)
    .map(toRollTable);
  for (const t of tables)
    db.prepare('UPDATE roll_tables SET images = ? WHERE id = ?').run(
      JSON.stringify(t.images.map((i) => (i === assetId ? null : i))),
      t.id,
    );
}

/** Entfernt eine Datei und alle Verweise darauf. */
export function deleteAsset(db: Db, dataDir: string, row: AssetRow): void {
  db.prepare('UPDATE scenes SET map_asset_id = NULL WHERE map_asset_id = ?').run(row.id);
  db.prepare('UPDATE tokens SET asset_id = NULL WHERE asset_id = ?').run(row.id);
  db.prepare('UPDATE handouts SET asset_id = NULL WHERE asset_id = ?').run(row.id);
  db.prepare('UPDATE messages SET image = NULL WHERE adventure_id = ? AND image = ?').run(
    row.adventureId,
    row.id,
  );
  removeTableImage(db, row.adventureId, row.id);
  db.prepare('DELETE FROM assets WHERE id = ?').run(row.id);
  if (row.kind === 'audio') {
    const scenes = db
      .prepare('SELECT id FROM scenes WHERE adventure_id = ? AND instr(mood, ?) > 0')
      .all(row.adventureId, row.id) as { id: string }[];
    for (const s of scenes) cleanSceneMood(db, row.adventureId, s.id);
    removeSoundTiles(db, row.adventureId, row.id);
  }
  for (const rel of [row.file, row.thumb, animationFile(row)])
    if (rel) fs.rmSync(assetPath(dataDir, rel), { force: true });
}

export function removeAdventureFiles(dataDir: string, adventureId: string): void {
  fs.rmSync(advDir(dataDir, adventureId), { recursive: true, force: true });
}

export const publicAsset = (row: AssetRow): Asset => toAsset(row);
