import fs from 'node:fs';
import { z } from 'zod';
import {
  CodedError,
  getTemplate,
  isTemplateId,
  PORTRAIT_MAX_BYTES,
  templateLayoutSchema,
  withoutSecret,
  type Asset,
  type Character,
  type Edition,
} from '@vtt/shared';
import { checkItemRolls, checkQuickRolls, SHEET_MAX_FIELDS, sheetJson } from './actions';
import { assetPath, deleteAsset, insertAssetRow, publicAsset } from './assets';
import { dataDirOf, newId, tx, type Db } from './db';
import { exportCharacter } from './exportShapes';
import { ownShapes } from './forms';
import { writePortrait, type PortraitCtx } from './portrait';
import { syncOwnRules } from './ownRules';
import { getAssetRow, getOne, toCharacter, type AssetRow } from './repo';
import { adoptTemplate, publishTemplates } from './sheetTemplates';

/*
 * Einzelner Charakter als Datei (#137): JSON mit Bogen und Porträt (Base64), ohne IDs, Besitzer,
 * Figuren und Begleiter. Sichern dürfen Besitzer und SL, einlesen nur die SL; der Bogen kommt als
 * NSC herein, Spieler sehen ihn also erst, wenn die SL ihn zuweist.
 */

const FORMAT = 'vtt-character';
const VERSION = 1;
/** Platzhalter statt der ID, die nur im alten Abenteuer gilt. */
const CUSTOM_TEMPLATE = 'custom';
/** Base64 braucht je 3 Byte 4 Zeichen. */
const PORTRAIT_MAX_BASE64 = 4 * Math.ceil(PORTRAIT_MAX_BYTES / 3);
/** Obergrenze der ganzen Datei: Porträt plus reichlich Platz für den Bogen. */
export const CHARACTER_FILE_MAX_BYTES = PORTRAIT_MAX_BASE64 + 1024 * 1024;

/** Das Porträt steckt als Bild in der Datei, nicht als ID im Bogen. */
const sheetSchema = exportCharacter.omit({ portrait: true });

const fileSchema = z
  .object({
    format: z.literal(FORMAT),
    version: z.literal(VERSION),
    /** Eigene Vorlage des Bogens (`templateId` = CUSTOM_TEMPLATE). */
    template: templateLayoutSchema.optional(),
    character: sheetSchema.extend({
      name: z.string().trim().min(1).max(120),
      templateId: z.string().refine((id) => id === CUSTOM_TEMPLATE || isTemplateId(id)),
      // Wie beim Bearbeiten: Ein leerer Eintrag machte die ganze Liste später unspeicherbar.
      quickRolls: sheetSchema.shape.quickRolls.refine((list) =>
        list.every((q) => q.label.trim() && q.expression.trim()),
      ),
    }),
    portrait: z
      .string()
      .min(1)
      .max(PORTRAIT_MAX_BASE64)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .optional(),
  })
  .refine((f) => (f.character.templateId === CUSTOM_TEMPLATE) === (f.template !== undefined));
type CharacterFile = z.infer<typeof fileSchema>;

/** Porträt als Base64; fehlt die Datei oder ist sie zu groß zum Einlesen, geht der Bogen ohne mit. */
function portraitData(db: Db, assetId: string | undefined): string | undefined {
  const row = assetId ? getAssetRow(db, assetId) : null;
  if (!row) return undefined;
  const file = assetPath(dataDirOf(db), row.file);
  if (!fs.existsSync(file) || fs.statSync(file).size > PORTRAIT_MAX_BYTES) return undefined;
  return fs.readFileSync(file).toString('base64');
}

/** Bogen in eigener Gestalt als Datei-Inhalt. Spieler nehmen Unerkanntes nur als Deckname mit. */
export function characterFile(
  db: Db,
  edition: Edition,
  character: Character,
  isGm: boolean,
): string {
  const own = ownShapes(db, edition, { characters: [character], tokens: [] }).characters[0]!;
  const portrait = portraitData(db, own.portrait);
  const template = isTemplateId(own.templateId) ? null : getTemplate(own.templateId);
  const content: CharacterFile = {
    format: FORMAT,
    version: VERSION,
    character: {
      name: own.name,
      templateId: template ? CUSTOM_TEMPLATE : own.templateId,
      values: own.values,
      custom: own.custom,
      quickRolls: own.quickRolls,
      items: isGm ? own.items : own.items.map(withoutSecret),
      conditions: own.conditions,
    },
    ...(portrait && { portrait }),
    ...(template && { template: { name: template.name, sections: template.sections } }),
  };
  return JSON.stringify(content);
}

function parseFile(buffer: Buffer): CharacterFile {
  try {
    return fileSchema.parse(JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, '')));
  } catch {
    throw new CodedError('characterFileInvalid');
  }
}

/** Dieselben Grenzen wie beim Bearbeiten eines Bogens; liefert die Spalten für die Datenbank. */
function sheetColumns({ character: c }: CharacterFile): string[] {
  if (Object.keys(c.values).length > SHEET_MAX_FIELDS) throw new CodedError('tooManyFields');
  return [
    sheetJson(c.values),
    sheetJson(c.custom),
    sheetJson(checkQuickRolls(c.quickRolls)),
    sheetJson(checkItemRolls(c.items.map((it) => (it.secret?.real ? it : withoutSecret(it))))),
    JSON.stringify([...new Set(c.conditions)]),
  ];
}

/**
 * Legt den Charakter als NSC an. `recheck` läuft nach dem Umwandeln des Bilds: Der Zugang kann
 * inzwischen entzogen worden sein.
 */
export async function importCharacter(
  ctx: PortraitCtx,
  buffer: Buffer,
  recheck: () => void,
): Promise<string> {
  const { db, rooms, advId } = ctx;
  const parsed = parseFile(buffer);
  const { name, templateId } = parsed.character;
  const columns = sheetColumns(parsed);
  const image: AssetRow | null = parsed.portrait
    ? await writePortrait(ctx, name, Buffer.from(parsed.portrait, 'base64'))
    : null;
  const id = newId();
  let adopted: ReturnType<typeof adoptTemplate> | null;
  try {
    recheck();
    adopted = tx(db, () => {
      if (image) insertAssetRow(db, image);
      const own = parsed.template ? adoptTemplate(db, advId, parsed.template) : null;
      db.prepare(
        'INSERT INTO characters (id, adventure_id, name, template_id, data, custom, quick_rolls, items, conditions, portrait) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(id, advId, name, own?.id ?? templateId, ...columns, image?.id ?? null);
      syncOwnRules(db, advId, id);
      return own;
    });
  } catch (err) {
    if (image) deleteAsset(db, dataDirOf(db), image);
    throw err;
  }
  if (image) {
    const asset: Asset = publicAsset(image);
    rooms.broadcastCreated(advId, 'asset', asset);
  }
  if (adopted?.added) publishTemplates(rooms, advId, adopted.list);
  // Nur an die SL: Spieler sollen von neuen NSC nichts erfahren.
  rooms.broadcastCreated(advId, 'character', getOne(db, 'characters', toCharacter, id, advId)!);
  return id;
}
