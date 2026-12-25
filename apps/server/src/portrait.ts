import sharp from 'sharp';
import {
  PORTRAIT_EDGE,
  PORTRAIT_MAX_BYTES,
  PORTRAIT_MAX_INPUT_EDGE,
  type Character,
} from '@vtt/shared';
import { isTextImage } from './textImages';
import { AssetError, deleteAsset, insertAssetRow, publicAsset, writeImageFiles } from './assets';
import { dataDirOf, newId, tx, type Db } from './db';
import { linkedTokens } from './hplink';
import { getAssetRow, getOne, toCharacter, toToken, type AssetRow } from './repo';
import type { Rooms } from './rooms';

/**
 * Eigenes Porträt (#123): einziger Upload, den Spieler auslösen dürfen. Je Charakter genau ein Bild,
 * klein und immer neu kodiert (ohne Metadaten, ohne Bewegung); ein neues ersetzt das alte.
 */
export interface PortraitCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** Nur PNG, JPEG, WebP am Inhalt erkannt: SVG & Co. erreichen den Bildleser gar nicht erst. */
const isPlainImage = (b: Buffer): boolean =>
  b.subarray(0, PNG.length).equals(PNG) ||
  b.subarray(0, JPEG.length).equals(JPEG) ||
  (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');

/** Maße aus dem Kopf prüfen, bevor das Bild entpackt wird. */
async function checkUpload(buffer: Buffer): Promise<void> {
  if (buffer.length > PORTRAIT_MAX_BYTES) throw new AssetError('fileTooLarge');
  if (!isPlainImage(buffer)) throw new AssetError('portraitFormat');
  const { width = 0, height = 0 } = await sharp(buffer)
    .metadata()
    .catch(() => {
      throw new AssetError('imageUnreadable');
    });
  if (Math.max(width, height) > PORTRAIT_MAX_INPUT_EDGE)
    throw new AssetError('portraitTooBig', { max: PORTRAIT_MAX_INPUT_EDGE });
}

/** Alles, was außer dem Charakter noch auf ein Bild zeigen kann (die SL darf es überall einsetzen). */
const REFERENCES = [
  ['characters', 'portrait'],
  ['tokens', 'asset_id'],
  ['tokens', 'own_look'],
  ['tokens', 'looks'],
  ['scenes', 'map_asset_id'],
  ['handouts', 'asset_id'],
  ['lore', 'asset_id'],
  ['compendium', 'data'],
  ['encounters', 'groups'],
  ['prefabs', 'data'],
  ['roll_tables', 'images'],
  ['messages', 'image'],
  ['journal', 'body'],
] as const;

const inUse = ({ db, rooms, advId }: PortraitCtx, assetId: string): boolean =>
  rooms.stage(advId)?.assetId === assetId ||
  isTextImage(db, advId, assetId) ||
  REFERENCES.some(
    ([table, column]) =>
      db
        .prepare(`SELECT 1 FROM ${table} WHERE adventure_id = ? AND instr("${column}", ?) > 0`)
        .get(advId, assetId) !== undefined,
  );

/** Nicht mehr gebrauchtes Porträt löschen; nutzt die SL es anderswo, bleibt es in der Bibliothek. */
export function releasePortrait(ctx: PortraitCtx, assetId: string | undefined): void {
  if (!assetId || inUse(ctx, assetId)) return;
  const row = getAssetRow(ctx.db, assetId);
  if (!row || row.adventureId !== ctx.advId) return;
  deleteAsset(ctx.db, dataDirOf(ctx.db), row);
  ctx.rooms.broadcastRemoveVisible(ctx.advId, 'asset', publicAsset(row));
}

/** Porträt (oder keins) an Charakter und Figuren setzen; von der SL gewählte Figurenbilder bleiben. */
function setPortrait(ctx: PortraitCtx, before: Character, assetId: string | null): void {
  const { db, rooms, advId } = ctx;
  const old = before.portrait ?? null;
  // In fremder Gestalt bleibt deren Bild; das neue Porträt kommt beim Zurückverwandeln.
  const tokens = before.form
    ? []
    : linkedTokens(db, advId, before.id).filter(
        // Zeigt die Figur ein anderes Bild, kommt das neue Porträt mit dem Grundbild (looks.ts).
        (t) => !t.looks?.shown && (t.assetId === old || (t.assetId === null && assetId !== null)),
      );
  tx(db, () => {
    db.prepare('UPDATE characters SET portrait = ? WHERE id = ?').run(assetId, before.id);
    for (const t of tokens)
      db.prepare('UPDATE tokens SET asset_id = ? WHERE id = ?').run(assetId, t.id);
  });
  rooms.broadcastEntity(
    advId,
    'character',
    getOne(db, 'characters', toCharacter, before.id, advId)!,
  );
  for (const t of tokens)
    rooms.broadcastEntity(advId, 'token', getOne(db, 'tokens', toToken, t.id, advId)!);
  releasePortrait(ctx, before.portrait);
}

/** Bild prüfen und klein ablegen; noch ohne Datenbank. */
export async function writePortrait(
  ctx: PortraitCtx,
  name: string,
  buffer: Buffer,
): Promise<AssetRow> {
  await checkUpload(buffer);
  return writeImageFiles(dataDirOf(ctx.db), {
    adventureId: ctx.advId,
    id: newId(16),
    name,
    still: buffer,
    animation: null,
    maxEdge: PORTRAIT_EDGE,
  });
}

/**
 * Neues Porträt speichern. `load` liefert den Charakter nur, wenn der Absender ihn (noch) bearbeiten
 * darf; es läuft nach dem Umwandeln erneut, weil sich Besitzer oder Bogen inzwischen ändern können.
 */
export async function storePortrait(
  ctx: PortraitCtx,
  buffer: Buffer,
  load: () => Character,
): Promise<string> {
  const row = await writePortrait(ctx, load().name, buffer);
  let current: Character;
  try {
    current = load();
    insertAssetRow(ctx.db, row);
  } catch (err) {
    deleteAsset(ctx.db, dataDirOf(ctx.db), row);
    throw err;
  }
  // Nur an die SL: Mit der ID könnte ein Spieler das Bild eines verborgenen NSC abrufen.
  ctx.rooms.broadcastCreated(ctx.advId, 'asset', publicAsset(row));
  setPortrait(ctx, current, row.id);
  return row.id;
}

export function removePortrait(ctx: PortraitCtx, character: Character): void {
  if (character.portrait) setPortrait(ctx, character, null);
}

/**
 * Frisch verknüpfte Figur ohne Bild bekommt das Porträt ihres Charakters. Trug sie bisher das
 * Porträt eines anderen Charakters (`previousId`), weicht es ebenso.
 */
export function adoptPortrait(db: Db, tokenId: string, previousId: string | null = null): void {
  db.prepare(
    `UPDATE tokens SET asset_id = (SELECT portrait FROM characters WHERE id = tokens.character_id)
     WHERE id = ? AND character_id IS NOT NULL
       AND (asset_id IS NULL OR asset_id = (SELECT portrait FROM characters WHERE id = ?))`,
  ).run(tokenId, previousId);
}
