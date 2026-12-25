import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import {
  COMPENDIUM_MAX,
  cleanTags,
  compendiumDataSchema,
  freeName,
  materialKey,
  TAGS_MAX,
  type CompendiumData,
  type CompendiumEntry,
  type LibraryEntry,
  type MaterialResult,
  type SameNameChoice,
} from '@vtt/shared';
import { ActionError } from './actions';
import { animationFile, assetPath, insertAssetRow, processImage, publicAsset } from './assets';
import { adventureFiles, bringFiles, dropFiles, type Files, type FileSource } from './bringFiles';
import { bookOf, cleanData, customEntries } from './compendium';
import { followBuildName, syncOwnRules } from './ownRules';
import { dataDirOf, newId, tx, type Db } from './db';
import { getAssetRow, getOne, toCharacter, toCompendium, type AssetRow } from './repo';
import { noteOrigins } from './refresh';
import type { Rooms } from './rooms';
import {
  ImportError,
  packAsset,
  safeUnzip,
  unpackImage,
  zipEntry,
  type ZipEntries,
} from './zipFiles';

/*
 * Eigenes Material (#228): eigene Kompendium-Einträge samt Bildern aus anderen Abenteuern derselben
 * Spielleitung oder aus einer Datei übernehmen. Der Aufrufer prüft, wem die Abenteuer gehören.
 */

export interface MaterialCtx {
  db: Db;
  rooms: Rooms;
  /** Abenteuer, in das die Einträge kommen. */
  advId: string;
}

type Row = Record<string, unknown>;

const dataOf = ({ id: _i, source: _s, ...data }: CompendiumEntry): CompendiumData => data;

/* ---------- Übernehmen ---------- */

interface Plan {
  add: CompendiumData[];
  replace: { id: string; entry: CompendiumData }[];
  kept: number;
  same: string[];
}

/** Alles außer dem Bild gleich? */
const sameText = (a: CompendiumData, b: CompendiumData): boolean =>
  isDeepStrictEqual({ ...a, assetId: null }, { ...b, assetId: null });

/** Gleicher Inhalt samt Bild; `false` heißt: gleichnamig, aber anders. */
async function sameEntry(
  db: Db,
  incoming: CompendiumData,
  own: CompendiumEntry,
  source: FileSource,
): Promise<boolean> {
  if (!sameText(incoming, dataOf(own))) return false;
  // Ein gelöschtes Bild zählt wie keins.
  const row = own.assetId ? getAssetRow(db, own.assetId) : null;
  if (!incoming.assetId || !row) return !incoming.assetId && !row;
  return source.matches(incoming.assetId, row);
}

const groupByKey = <T extends CompendiumData>(list: readonly T[]): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const e of list) out.set(materialKey(e), [...(out.get(materialKey(e)) ?? []), e]);
  return out;
};

/** Wer kommt dazu, wer ersetzt wen? Gleichnamig zählt nur gegenüber schon Vorhandenem. */
async function planMaterial(
  ctx: MaterialCtx,
  offered: readonly CompendiumData[],
  source: FileSource,
  onSame: SameNameChoice | undefined,
): Promise<Plan> {
  const { db, advId } = ctx;
  const incoming = offered.map((e) =>
    e.assetId && !source.has(e.assetId) ? { ...e, assetId: null } : e,
  );
  const own = groupByKey(customEntries(db, advId));
  const taken = new Set([...own.keys(), ...incoming.map(materialKey)]);
  const plan: Plan = { add: [], replace: [], kept: 0, same: [] };
  for (const [key, list] of groupByKey(incoming)) {
    const mine = own.get(key) ?? [];
    // Vorhandenes, das genauso hereinkommt oder schon ersetzt ist: nicht (nochmal) überschreiben.
    const settled = new Set<string>();
    const fresh: CompendiumData[] = [];
    for (const e of list) {
      const known: string[] = [];
      for (const x of mine) if (await sameEntry(db, e, x, source)) known.push(x.id);
      known.forEach((id) => settled.add(id));
      const twice = fresh.some((x) => x.assetId === e.assetId && sameText(x, e));
      if (known.length || twice) plan.kept++;
      else fresh.push(e);
    }
    for (const e of fresh) {
      if (!mine.length) plan.add.push(e);
      else if (!onSame) plan.same.push(e.name);
      else if (onSame === 'keep') plan.kept++;
      else {
        const target = onSame === 'replace' ? mine.find((x) => !settled.has(x.id)) : undefined;
        if (target) {
          settled.add(target.id);
          plan.replace.push({ id: target.id, entry: e });
        } else {
          const name = freeName(e, taken);
          taken.add(materialKey({ ...e, name }));
          // Der englische Name gälte sonst auf Bögen für beide.
          plan.add.push({ ...e, name, ...(e.build ? { nameEn: '' } : {}) });
        }
      }
    }
  }
  return plan;
}

function checkRoom({ db, advId }: MaterialCtx, more: number): void {
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM compendium WHERE adventure_id = ?')
    .get(advId) as { n: number };
  if (Number(n) + more > COMPENDIUM_MAX) throw new ActionError('compendiumFull');
}

/** Einträge in einem Zug schreiben; liefert die IDs. */
function writePlan({ db, advId }: MaterialCtx, plan: Plan, files: Files): string[] {
  const linked = (e: CompendiumData) =>
    JSON.stringify({ ...e, assetId: (e.assetId && files.ids.get(e.assetId)) || null });
  for (const row of files.added) insertAssetRow(db, row);
  const insert = (e: CompendiumData): string => {
    const id = newId();
    db.prepare(
      'INSERT INTO compendium (id, adventure_id, kind, data, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, advId, e.kind, linked(e), Date.now());
    return id;
  };
  const monsters = plan.replace.filter((r) => r.entry.kind === 'monster');
  if (monsters.length)
    noteOrigins(
      db,
      advId,
      monsters.map((r) => r.id),
    );
  const replaced = plan.replace.map(({ id, entry }) => {
    const { changes } = db
      .prepare('UPDATE compendium SET data = ?, updated_at = ? WHERE id = ? AND adventure_id = ?')
      .run(linked(entry), Date.now(), id, advId);
    // Inzwischen gelöscht: neu anlegen.
    return Number(changes) > 0 ? id : insert(entry);
  });
  return [...replaced, ...plan.add.map(insert)];
}

/**
 * Einträge übernehmen. Gibt es gleichnamige und keine Wahl (`onSame`), geschieht nichts und `same`
 * nennt sie. `recheck` läuft nach dem Ablegen der Bilder: Der Zugang kann inzwischen weg sein.
 */
async function takeMaterial(
  ctx: MaterialCtx,
  incoming: readonly CompendiumData[],
  source: FileSource,
  onSame: SameNameChoice | undefined,
  recheck: () => void,
): Promise<MaterialResult> {
  const { db, rooms, advId } = ctx;
  const plan = await planMaterial(ctx, incoming, source, onSame);
  if (plan.same.length) return { added: 0, replaced: 0, kept: 0, same: plan.same };
  const files: Files = { ids: new Map(), added: [] };
  let written: string[];
  const touched = new Set<string>();
  try {
    checkRoom(ctx, plan.add.length);
    const images = [...plan.add, ...plan.replace.map((r) => r.entry)].map((e) => e.assetId);
    await bringFiles(
      db,
      advId,
      source,
      images.filter((id) => id !== null),
      files,
    );
    recheck();
    written = tx(db, () => {
      const old = new Map(customEntries(db, advId).map((e) => [e.id, e]));
      const book = bookOf(db, advId);
      const ids = writePlan(ctx, plan, files);
      checkRoom(ctx, 0);
      const renamed = plan.replace.flatMap(({ id, entry }) => {
        const was = old.get(id);
        return was ? [followBuildName(db, advId, book, was, entry)] : [];
      });
      [...renamed.flatMap((r) => r.sheets), ...syncOwnRules(db, advId)].forEach((id) =>
        touched.add(id),
      );
      return [...new Set([...ids, ...renamed.flatMap((r) => r.entries)])];
    });
  } catch (err) {
    dropFiles(db, files.added);
    throw err;
  }
  for (const row of files.added) rooms.broadcastCreated(advId, 'asset', publicAsset(row));
  for (const id of written)
    rooms.broadcastCreated(advId, 'compendium', getOne(db, 'compendium', toCompendium, id, advId)!);
  for (const id of touched)
    rooms.broadcastEntity(advId, 'character', getOne(db, 'characters', toCharacter, id, advId)!);
  return { added: plan.add.length, replaced: plan.replace.length, kept: plan.kept, same: [] };
}

/* ---------- Aus anderen Abenteuern ---------- */

/** Höchstzahl der Einträge in der Auswahl. */
const LIBRARY_LIMIT = 5000;

export function listLibraryEntries(db: Db, gmId: string, advId: string): LibraryEntry[] {
  const rows = db
    .prepare(
      `SELECT compendium.*, adventures.name AS adventure_name FROM compendium
       JOIN adventures ON adventures.id = compendium.adventure_id
       WHERE adventures.gm_id = ? AND compendium.adventure_id != ?
       ORDER BY adventures.name, compendium.adventure_id, compendium.rowid
       LIMIT ${LIBRARY_LIMIT}`,
    )
    .all(gmId, advId) as Row[];
  return rows.map((r) => {
    const { id, kind, name, nameEn, meta, system, assetId } = toCompendium(r);
    return {
      ...{ id, kind, name, nameEn, meta, system, assetId },
      adventureId: String(r.adventure_id),
      adventureName: String(r.adventure_name),
    };
  });
}

/** Einträge anderer Abenteuer von `gmId` übernehmen; null = fehlt oder gehört jemand anderem. */
export async function takeLibraryEntries(
  ctx: MaterialCtx,
  gmId: string,
  request: { ids: readonly string[]; onSame?: SameNameChoice | undefined },
  recheck: () => void,
): Promise<MaterialResult | null> {
  const rows = ctx.db
    .prepare(
      `SELECT compendium.* FROM compendium
       JOIN adventures ON adventures.id = compendium.adventure_id
       WHERE adventures.gm_id = ? AND compendium.adventure_id != ?
         AND compendium.id IN (SELECT value FROM json_each(?))
       ORDER BY compendium.rowid`,
    )
    .all(gmId, ctx.advId, JSON.stringify(request.ids)) as Row[];
  if (rows.length < new Set(request.ids).size) return null;
  const source = adventureFiles(ctx.db, new Set(rows.map((r) => String(r.adventure_id))));
  const entries = rows.map((r) => dataOf(toCompendium(r)));
  return takeMaterial(ctx, entries, source, request.onSame, recheck);
}

/* ---------- Als Datei ---------- */

const FORMAT = 'vtt-compendium';
const VERSION = 1;
const CONTENT = 'kompendium.json';

const fileSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  entries: z.array(compendiumDataSchema).max(COMPENDIUM_MAX),
  images: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().max(120),
        file: z.string().max(200),
        animation: z.string().max(200).optional(),
        tags: z.array(z.string()).max(TAGS_MAX).transform(cleanTags).optional(),
      }),
    )
    .max(COMPENDIUM_MAX)
    // Jede Datei nur einmal: Sonst füllte ein kleines Archiv mit tausend Verweisen die Platte.
    .refine((list) => {
      const names = list.flatMap((i) => (i.animation ? [i.file, i.animation] : [i.file]));
      const unique = (all: readonly string[]) => new Set(all).size === all.length;
      return unique(list.map((i) => i.id)) && unique(names);
    }),
});
type MaterialFile = z.infer<typeof fileSchema>;

/** Alle eigenen Einträge samt Bildern als ZIP. */
export function exportMaterial(db: Db, advId: string): Uint8Array {
  const files: Zippable = {};
  const entries = customEntries(db, advId).map(dataOf);
  const images = [...new Set(entries.map((e) => e.assetId))].flatMap((id) => {
    const row = id ? getAssetRow(db, id) : null;
    const packed = row?.adventureId === advId ? packAsset(files, dataDirOf(db), row) : null;
    if (packed?.kind !== 'image') return [];
    const { kind: _k, mime: _m, ...image } = packed;
    return [image];
  });
  const known = new Set(images.map((i) => i.id));
  const content: MaterialFile = {
    format: FORMAT,
    version: VERSION,
    entries: entries.map((e) => (e.assetId && known.has(e.assetId) ? e : { ...e, assetId: null })),
    images,
  };
  files[CONTENT] = strToU8(JSON.stringify(content, null, 2));
  return zipSync(files);
}

/** Bilder aus dem Archiv; beim zweiten Einlesen findet sich das Bild vom ersten Mal. */
function archiveFiles(db: Db, entries: ZipEntries, images: MaterialFile['images']): FileSource {
  const dataDir = dataDirOf(db);
  const byId = new Map(images.map((i) => [i.id, i]));
  const equal = async (packed: Buffer | undefined, rel: string | null): Promise<boolean> => {
    if (!packed || !rel) return !packed && !rel;
    const file = assetPath(dataDir, rel);
    if (!fs.existsSync(file) || fs.statSync(file).size !== packed.length) return false;
    return packed.equals(await fs.promises.readFile(file));
  };
  // Einlesen wandelt Bilder neu um: So sähe die abgelegte Fassung aus.
  const converted = new Map<string, Promise<Buffer>>();
  const convert = (id: string, still: Buffer): Promise<Buffer> => {
    const known = converted.get(id) ?? processImage(still).then((r) => r.data);
    converted.set(id, known);
    return known;
  };
  return {
    has: (id) => zipEntry(entries, byId.get(id)?.file) !== undefined,
    matches: async (id: string, row: AssetRow) => {
      const image = byId.get(id);
      const still = zipEntry(entries, image?.file);
      if (!image || !still || row.kind !== 'image' || row.name !== image.name) return false;
      if (!(await equal(zipEntry(entries, image.animation), animationFile(row)))) return false;
      return (await equal(still, row.file)) || equal(await convert(id, still), row.file);
    },
    store: async (id, advId) => {
      const image = byId.get(id);
      return image ? unpackImage(dataDir, advId, entries, image) : null;
    },
  };
}

function parseMaterial(entries: ZipEntries): MaterialFile {
  try {
    const raw = zipEntry(entries, CONTENT);
    const file = fileSchema.parse(JSON.parse(strFromU8(raw!)));
    const known = new Set(file.images.map((i) => i.id));
    return {
      ...file,
      // Dieselben Regeln wie beim Anlegen im Editor; Verweise nur auf Bilder der Datei.
      entries: file.entries.map((e) => {
        const data = cleanData(e);
        return { ...data, assetId: data.assetId && known.has(data.assetId) ? data.assetId : null };
      }),
    };
  } catch {
    throw new ImportError('materialFileInvalid');
  }
}

export async function importMaterial(
  ctx: MaterialCtx,
  zip: Uint8Array,
  onSame: SameNameChoice | undefined,
  recheck: () => void,
): Promise<MaterialResult> {
  const entries = safeUnzip(zip);
  const file = parseMaterial(entries);
  const source = archiveFiles(ctx.db, entries, file.images);
  return takeMaterial(ctx, file.entries, source, onSame, recheck);
}
