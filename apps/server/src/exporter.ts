import { tempOrNull } from './hplink';
import { looksColumn } from './looks';
import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import { mapLayoutSchema } from '@vtt/shared/mapgen';
import {
  isBuildKind,
  mapLookImages,
  COMPENDIUM_MAX,
  compendiumDataSchema,
  CLOCK_MAX_SEGMENTS,
  CLOCK_MIN_SEGMENTS,
  MAX_CLOCKS,
  MAX_DECKS,
  MAX_ENCOUNTERS,
  encounterGroupsSchema,
  MAX_JOURNAL_ENTRIES,
  MAX_ROW_LENGTH,
  MAX_TABLE_DICE,
  MAX_TABLE_NAME,
  MAX_TABLE_ROWS,
  isTableDice,
  folderName,
  JOURNAL_BODY_MAX,
  LORE_GM_AUTHOR,
  LORE_REMARKS_MAX,
  MAX_LORE,
  houseRuleFields,
  loreFields,
  MAX_HOUSE_RULES,
  loreRemarkText,
  MAX_DECK_CARDS,
  DECK_CARD_MAX_LENGTH,
  clampFilled,
  SCENE_PARTICLES,
  WEATHERS,
  EMPTY_FOG,
  validDrawingShape,
  FOG_ALL,
  FOG_BRUSH_MAX,
  FOG_BRUSH_MIN,
  validFogShape,
  FOG_MAX_CELLS,
  FOG_MAX_POINTS,
  travelSchema,
  crawlRulesSchema,
  TERRAINS,
  type Travel,
  FOG_MAX_SHAPES,
  MAX_WALLS,
  MAX_DOORS,
  normalizeDoor,
  DARK_ZONES_MAX,
  REGIONS_MAX,
  LOOT_MAX,
  PROPS_MAX,
  SCENE_LIGHTS_MAX,
  lightSchema,
  propSchema,
  mapImagesIn,
  remapProps,
  remapLevers,
  type LeverKind,
  PINS_MAX,
  PARTY_COINS_MAX,
  PARTY_ITEMS_MAX,
  EMPTY_MOOD,
  normalizeParty,
  remapMood,
  sceneMoodSchema,
  partyItemSchema,
  shopSchema,
  SHOPS_MAX,
  planStepSchema,
  PLAN_STEPS_MAX,
  questSchema,
  QUESTS_MAX,
  BOUNDARIES_MAX,
  boundarySchema,
  registerTemplates,
  SHEET_TEMPLATES_MAX,
  sheetTemplateSchema,
  templatesOf,
  remapPlan,
  sessionSchema,
  calendarDataSchema,
  PLAYER_RIGHTS,
  normalizeRights,
  pinSchema,
  type Region,
  type RegionInput,
  DARK_ZONE_MAX_R,
  DARK_ZONE_MIN_R,
  MAX_GAME_SECONDS,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  gridOffset,
  remapSoundboard,
  soundboardSchema,
  knowledgePatch,
  cleanTags,
  TAGS_MAX,
  AUTO_HP_MODES,
  EDITIONS,
  normalizeAutoHp,
  normalizeEdition,
  type SheetOrigin,
  EFFECTS_PER_TOKEN,
  EFFECT_TEMPLATES_MAX,
  tokenEffectSchema,
  tokenBreakSchema,
  CONDITIONS,
  layoutZones,
  zoneListSchema,
} from '@vtt/shared';
import { cleanData } from './compendium';
import { syncOwnRules } from './ownRules';
import type { Db } from './db';
import { newId, tx } from './db';
import { importTemplates } from './sheetTemplates';
import { assetPath, insertAssetRow, assetKindForMime, isPdf, writePdfFiles } from './assets';
import { ownShapes } from './forms';
import { importedKnowledge } from './knowledge';
import { linkCarriers } from './carry';
import {
  exportCharacter,
  exportOrigin,
  exportDoor,
  exportDrawing,
  exportLoot,
  exportRegion,
  exportToken,
  exportWall,
} from './exportShapes';
import {
  ImportError,
  packAsset,
  safeUnzip,
  unpackImage,
  zipEntry,
  type ZipEntries,
} from './zipFiles';
import { exportPrefabs, importPrefabs, prefabsExport } from './prefabData';
import { loadAdventureData, parseJson, toAssetRow, toDeckRow, type AssetRow } from './repo';
import { shuffledPile } from './decks';
import { sceneLayout } from './mapbuild';
import {
  areasExport,
  concentrationExport,
  exportConcentration,
  exportMacros,
  importLive,
  macrosExport,
} from './exportLive';

const wallCoord = z.number().min(-FOG_ALL).max(FOG_ALL);

/*
 * Export eines Abenteuers als ZIP: adventure.json + Dateien unter files/.
 * Spieler, Protokoll und Einladungslink werden nicht exportiert;
 * Spieler-Charaktere werden beim Import zu Nichtspielercharakteren.
 */

const FORMAT = 'vtt-adventure';
const VERSION = 1;

const idS = z.string().min(1).max(64);
export const exportSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  adventure: z.object({
    name: z.string().min(1).max(120),
    activeSceneId: idS.nullable(),
    /** Spielzeit (ältere Exporte ohne). */
    time: z
      .object({
        seconds: z.number().int().min(0).max(MAX_GAME_SECONDS),
        shown: z.boolean(),
        meals: z.literal(true).optional(),
      })
      .optional(),
    /** Kalender samt Einträgen (ältere Exporte ohne). */
    calendar: calendarDataSchema.optional(),
    /** Rechte der Spieler (ältere Exporte ohne = alles erlaubt). */
    rights: z.partialRecord(z.enum(PLAYER_RIGHTS), z.boolean()).optional(),
    /** Was Spieler über neue Gegner wissen (ältere Exporte ohne). */
    foeKnowledge: knowledgePatch.optional(),
    /** Regelstand D&D 5e (ältere Exporte ohne = 2014). */
    edition: z.enum(EDITIONS).optional(),
    /** Schaden von selbst buchen (ältere Exporte ohne = aus). */
    autoHp: z.enum(AUTO_HP_MODES).optional(),
    /** Gruppenkasse/-inventar (ältere Exporte ohne; beim Import normalisiert). */
    party: z
      .object({
        coins: z.number().int().min(0).max(PARTY_COINS_MAX),
        items: z
          .array(partyItemSchema.extend({ id: z.string().min(1).max(64) }))
          .max(PARTY_ITEMS_MAX),
      })
      .optional(),
    /** Händler (ältere Exporte ohne); beim Import geschlossen. */
    shops: z.array(shopSchema).max(SHOPS_MAX).optional(),
    /** Ablaufplan und Aufgaben (ältere Exporte ohne). */
    effectTemplates: z.array(tokenEffectSchema).max(EFFECT_TEMPLATES_MAX).optional(),
    plan: z.array(planStepSchema).max(PLAN_STEPS_MAX).optional(),
    quests: z.array(questSchema).max(QUESTS_MAX).optional(),
    /** Linien und Schleier (ältere Exporte ohne). */
    boundaries: z.array(boundarySchema).max(BOUNDARIES_MAX).optional(),
    /** Eigene Bogen-Vorlagen (ältere Exporte ohne). */
    sheetTemplates: z.array(sheetTemplateSchema).max(SHEET_TEMPLATES_MAX).optional(),
    /** Nächste Sitzung ohne Antworten (Spieler werden nicht exportiert). */
    schedule: sessionSchema.nullish(),
    /** Klangbrett der SL (ältere Exporte ohne). */
    soundboard: soundboardSchema.optional(),
  }),
  assets: z
    .array(
      z.object({
        id: idS,
        kind: z.enum(['image', 'audio', 'pdf']),
        name: z.string().max(120),
        mime: z.string().max(60),
        file: z.string().max(200),
        /** Bewegte Fassung (animierte Karte/Figur). */
        animation: z.string().max(200).optional(),
        /** Seite 1 einer PDF als Bild. */
        cover: z.string().max(200).optional(),
        /** Schlagworte (ältere Exporte ohne). */
        tags: z.array(z.string()).max(TAGS_MAX).transform(cleanTags).optional(),
      }),
    )
    .max(5000),
  scenes: z
    .array(
      z.object({
        id: idS,
        name: z.string().max(120),
        mapAssetId: idS.nullable(),
        mapWidth: z.number(),
        mapHeight: z.number(),
        gridSize: z.number().min(GRID_SIZE_MIN).max(GRID_SIZE_MAX),
        gridOffsetX: gridOffset.optional(),
        gridOffsetY: gridOffset.optional(),
        gridVisible: z.boolean(),
        gridType: z.enum(['square', 'hex']).optional(),
        gridDistance: z.number().min(0.01).max(10_000).optional(),
        gridUnit: z.string().trim().min(1).max(8).optional(),
        darkness: z.number().min(0).max(1).optional(),
        daylight: z.literal(true).optional(),
        weather: z.enum(WEATHERS).optional(),
        particles: z.enum(SCENE_PARTICLES).optional(),
        mood: sceneMoodSchema.optional(),
        walls: z.array(exportWall).max(MAX_WALLS).optional(),
        doors: z.array(exportDoor).max(MAX_DOORS).optional(),
        darkZones: z
          .array(
            z.object({
              x: wallCoord,
              y: wallCoord,
              r: z.number().min(DARK_ZONE_MIN_R).max(DARK_ZONE_MAX_R),
            }),
          )
          .max(DARK_ZONES_MAX)
          .optional(),
        regions: z.array(exportRegion).max(REGIONS_MAX).optional(),
        pins: z
          .array(pinSchema.extend({ id: z.string().min(1).max(64) }))
          .max(PINS_MAX)
          .optional(),
        areas: areasExport,
        loot: z.array(exportLoot).max(LOOT_MAX).optional(),
        props: z.array(propSchema).max(PROPS_MAX).optional(),
        lights: z.array(lightSchema).max(SCENE_LIGHTS_MAX).optional(),
        level: z.object({ building: idS, floor: z.number().int().min(-1000).max(1000) }).optional(),
        sort: z.number().int(),
        folder: folderName.default(''),
        layout: mapLayoutSchema.nullable().optional(),
        travel: travelSchema.optional(),
        crawl: crawlRulesSchema.optional(),
        zones: zoneListSchema.optional(),
        fog: z
          .object({
            enabled: z.boolean(),
            shapes: z
              .array(
                z
                  .object({
                    op: z.enum(['reveal', 'hide']),
                    points: z
                      .array(z.number().min(-FOG_ALL).max(FOG_ALL))
                      .max(Math.max(FOG_MAX_POINTS, FOG_MAX_CELLS) * 2),
                    brush: z.number().min(FOG_BRUSH_MIN).max(FOG_BRUSH_MAX).optional(),
                    cell: z
                      .object({
                        type: z.enum(['square', 'hex']),
                        size: z.number().min(GRID_SIZE_MIN).max(GRID_SIZE_MAX),
                        x: gridOffset,
                        y: gridOffset,
                      })
                      .optional(),
                  })
                  .refine(validFogShape),
              )
              .max(FOG_MAX_SHAPES),
          })
          .optional(),
      }),
    )
    .max(1000),
  tokens: z
    .array(
      exportToken.extend({
        id: idS,
        sceneId: idS,
        characterId: idS.nullable().optional(),
        /** Auren der Figur. */
        areas: areasExport,
        effects: z.array(tokenEffectSchema).max(EFFECTS_PER_TOKEN).optional(),
        // `cause` zeigt auf eine Nachricht, die hier nicht mitkommt.
        breaks: z.array(tokenBreakSchema).max(CONDITIONS.length).optional().catch(undefined),
        carrier: idS.optional(),
      }),
    )
    .max(20000),
  handouts: z
    .array(
      z.object({
        id: idS,
        title: z.string().max(120),
        body: z.string().max(20000),
        assetId: idS.nullable(),
        visibility: z.enum(['none', 'all', 'some']),
        folder: folderName.default(''),
      }),
    )
    .max(5000),
  rollTables: z
    .array(
      z.object({
        id: idS,
        name: z.string().max(MAX_TABLE_NAME),
        rows: z.array(z.string().max(MAX_ROW_LENGTH)).max(MAX_TABLE_ROWS),
        dice: z.string().max(MAX_TABLE_DICE).refine(isTableDice).default(''),
        images: z.array(idS.nullable()).max(MAX_TABLE_ROWS).default([]),
        once: z.boolean().default(false),
        used: z.array(z.boolean()).max(MAX_TABLE_ROWS).default([]),
      }),
    )
    .max(1000)
    .default([]),
  clocks: z
    .array(
      z.object({
        id: idS,
        name: z.string().trim().min(1).max(80),
        segments: z.number().int().min(CLOCK_MIN_SEGMENTS).max(CLOCK_MAX_SEGMENTS),
        filled: z.number().int().min(0).max(CLOCK_MAX_SEGMENTS),
        visible: z.boolean(),
        playersCanEdit: z.boolean(),
      }),
    )
    .max(MAX_CLOCKS)
    .default([]),
  journal: z
    .array(
      z.object({
        id: idS,
        title: z.string().trim().min(1).max(120),
        body: z.string().max(JOURNAL_BODY_MAX),
        editedBy: z.string().max(120),
      }),
    )
    .max(MAX_JOURNAL_ENTRIES)
    .default([]),
  /** Personen und Orte (ältere Exporte ohne). */
  lore: z
    .array(
      z.object({
        id: idS,
        ...loreFields,
        remarks: z
          .array(
            z.object({
              authorId: z.enum(['', LORE_GM_AUTHOR]),
              author: z.string().max(120),
              text: loreRemarkText,
            }),
          )
          .max(LORE_REMARKS_MAX),
      }),
    )
    .max(MAX_LORE)
    .default([]),
  /** Hausregeln (ältere Exporte ohne). */
  houseRules: z
    .array(z.object({ id: idS, ...houseRuleFields }))
    .max(MAX_HOUSE_RULES)
    .default([]),
  compendium: z
    .array(compendiumDataSchema.extend({ id: idS }))
    .max(COMPENDIUM_MAX)
    .default([]),
  /** Bausteine (ältere Exporte ohne). */
  prefabs: prefabsExport,
  encounters: z
    .array(
      z.object({
        /** Ziel für Schritte im Ablaufplan (ältere Exporte ohne). */
        id: idS.optional(),
        sceneId: idS,
        name: z.string().trim().min(1).max(80),
        groups: encounterGroupsSchema,
      }),
    )
    .max(MAX_ENCOUNTERS)
    .default([]),
  decks: z
    .array(
      z.object({
        id: idS,
        name: z.string().trim().min(1).max(80),
        cards: z
          .array(z.string().trim().min(1).max(DECK_CARD_MAX_LENGTH))
          .min(1)
          .max(MAX_DECK_CARDS),
        pile: z
          .array(
            z
              .number()
              .int()
              .min(0)
              .max(MAX_DECK_CARDS - 1),
          )
          .max(MAX_DECK_CARDS),
        visible: z.boolean(),
        playersCanDraw: z.boolean(),
      }),
    )
    .max(MAX_DECKS)
    .default([]),
  drawings: z
    .array(exportDrawing.extend({ id: idS, sceneId: idS }))
    .max(20000)
    .transform((list) => list.filter(validDrawingShape))
    .default([]),
  notes: z
    .array(
      z.object({
        id: idS,
        title: z.string().max(120),
        body: z.string().max(20000),
        sceneId: idS.nullable(),
        folder: folderName.default(''),
      }),
    )
    .max(5000),
  characters: z
    .array(
      exportCharacter.extend({
        id: idS,
        folder: folderName.default(''),
        sort: z.number().int().optional(),
        /** Kompendium-Eintrag eines Monsterbogens (ältere Exporte ohne). */
        origin: exportOrigin.optional(),
      }),
    )
    .max(5000),
  /** Makroleiste der SL (ältere Exporte ohne). */
  macros: macrosExport,
  /** Konzentration auf laufende Flächen (ältere Exporte ohne). */
  concentration: concentrationExport,
});

export type ExportData = z.infer<typeof exportSchema>;

/** Stapelreihenfolge aus einer Datei: jede Karte höchstens einmal, alle Indizes gültig. */
type ImportedRegion = RegionInput & { id: string };
/** Neue Region-IDs je Szene (alte Szenen-ID → alte Region-ID → neue ID). */
type RegionIds = Map<string, Map<string, string>>;

const newRegionIds = (scenes: readonly { id: string; regions?: ImportedRegion[] }[]): RegionIds =>
  new Map(scenes.map((s) => [s.id, new Map((s.regions ?? []).map((r) => [r.id, newId()]))]));

/** Regionen übernehmen: neue IDs, Teleportziele (auch in andere Szenen) und Ton-Dateien umschreiben. */
function importRegions(
  sceneId: string,
  regions: readonly ImportedRegion[],
  allIds: RegionIds,
  remap: (old: string | null) => string | null,
  leverOf: (kind: LeverKind, old: string) => string | undefined,
): Region[] {
  const ids = allIds.get(sceneId)!;
  const target = (old: string): string | null =>
    ids.get(old) ?? [...allIds.values()].find((m) => m.has(old))?.get(old) ?? null;
  return remapLevers(regions, leverOf).map((r) => ({
    ...r,
    id: ids.get(r.id)!,
    targetId: r.targetId ? target(r.targetId) : null,
    soundId: remap(r.soundId),
  }));
}

function validPile(pile: number[], size: number): boolean {
  return pile.every((i) => i < size) && new Set(pile).size === pile.length;
}

export const assetRowsOf = (db: Db, adventureId: string): AssetRow[] =>
  (
    db.prepare('SELECT * FROM assets WHERE adventure_id = ?').all(adventureId) as Record<
      string,
      unknown
    >[]
  ).map(toAssetRow);

/** Reise-Einstellungen mit den neuen IDs der Tabellen; fehlende fallen weg. */
function remapTravel(t: Travel, tableOf: (old: string) => string | null): Travel {
  const tables: Travel['tables'] = {};
  for (const terrain of TERRAINS) {
    const old = t.tables[terrain];
    const id = old ? tableOf(old) : null;
    if (id) tables[terrain] = id;
  }
  return { ...t, tables };
}

export function exportAdventure(
  db: Db,
  dataDir: string,
  adventureId: string,
): { name: string; zip: Uint8Array } | null {
  const content = adventureJson(db, adventureId);
  if (!content) return null;
  const rows = assetRowsOf(db, adventureId);

  const files: Zippable = {};
  const assets: ExportData['assets'] = [];
  for (const a of rows) {
    const packed = packAsset(files, dataDir, a);
    if (packed) assets.push(packed);
  }

  files['adventure.json'] = strToU8(JSON.stringify({ ...content, assets }, null, 2));
  return { name: content.adventure.name, zip: zipSync(files) };
}

/** Herkunft der Monsterbögen (steht nicht am Bogen, den die Geräte bekommen). */
function characterOrigins(db: Db, adventureId: string): Map<string, { origin: SheetOrigin }> {
  const rows = db
    .prepare('SELECT id, origin FROM characters WHERE adventure_id = ? AND origin IS NOT NULL')
    .all(adventureId) as { id: string; origin: string }[];
  return new Map(
    rows.flatMap((r) => {
      const origin = parseJson<SheetOrigin | null>(r.origin, null);
      return origin ? [[r.id, { origin }] as const] : [];
    }),
  );
}

/** Inhalt eines Abenteuers wie im Export, noch ohne Dateiliste. */
export function adventureJson(db: Db, adventureId: string): ExportData | null {
  const loaded = loadAdventureData(db, adventureId);
  if (!loaded) return null;
  const data = { ...loaded, ...ownShapes(db, loaded.adventure.edition, loaded) };
  const origins = characterOrigins(db, adventureId);
  return {
    format: FORMAT,
    version: VERSION,
    adventure: {
      name: data.adventure.name,
      activeSceneId: data.adventure.activeSceneId,
      time: data.adventure.time,
      calendar: data.adventure.calendar,
      party: data.adventure.party,
      shops: data.adventure.shops,
      plan: data.adventure.plan,
      effectTemplates: data.adventure.effectTemplates,
      quests: data.adventure.quests,
      boundaries: data.adventure.boundaries,
      sheetTemplates: [...templatesOf(adventureId)],
      schedule: data.adventure.schedule && { ...data.adventure.schedule, answers: {} },
      rights: data.adventure.rights,
      foeKnowledge: data.adventure.foeKnowledge,
      edition: data.adventure.edition,
      autoHp: data.adventure.autoHp.mode,
      soundboard: data.adventure.soundboard,
    },
    assets: [],
    scenes: data.scenes.map((sc) => ({
      ...sc,
      folder: sc.folder ?? '',
      zones: sc.zones?.map(({ gap = 'near', ...zone }) => ({ ...zone, gap })),
      layout: sceneLayout(db, adventureId, sc.id),
    })),
    tokens: data.tokens.map(({ ownerPlayerId: _o, ...t }) => t),
    handouts: data.handouts.map((h) => ({
      id: h.id,
      title: h.title,
      body: h.body,
      assetId: h.assetId,
      visibility: h.visibility === 'some' ? 'none' : h.visibility,
      folder: h.folder,
    })),
    notes: data.notes.map(({ updatedAt: _u, ...n }) => n),
    rollTables: data.rollTables.map(({ updatedAt: _u, ...t }) => t),
    clocks: data.clocks.map(({ createdAt: _c, ...c }) => c),
    journal: data.journal.map(({ updatedAt: _u, ...j }) => j),
    // Wer am neuen Tisch sitzt, ist offen: Anmerkungen der Spieler behalten nur ihren Namen.
    // Nur einzelnen Spielern Bekanntes beginnt dort verdeckt.
    lore: data.lore.map(({ playerIds: _p, ...e }) => ({
      ...e,
      remarks: e.remarks.map(({ authorId, author, text }) => ({
        authorId: authorId === LORE_GM_AUTHOR ? LORE_GM_AUTHOR : '',
        author,
        text,
      })),
    })),
    houseRules: data.houseRules,
    compendium: data.compendium.map(({ source: _s, ...e }) => e),
    prefabs: exportPrefabs(db, adventureId),
    encounters: data.encounters.map(({ id, sceneId, name, groups }) => ({
      id,
      sceneId,
      name,
      groups,
    })),
    decks: (
      db
        .prepare('SELECT * FROM decks WHERE adventure_id = ? ORDER BY created_at, rowid')
        .all(adventureId) as Record<string, unknown>[]
    )
      .map(toDeckRow)
      .map(({ deck, cards, pile }) => ({
        id: deck.id,
        name: deck.name,
        cards,
        pile,
        visible: deck.visible,
        playersCanDraw: deck.playersCanDraw,
      })),
    drawings: data.drawings.map(({ authorId: _a, ...d }) => d),
    characters: data.characters.map(({ ownerPlayerId: _o, ...c }) => ({
      ...c,
      folder: c.folder ?? '',
      ...origins.get(c.id),
    })),
    macros: exportMacros(db, adventureId),
    concentration: exportConcentration(db, adventureId, data),
  };
}

interface ImportTarget {
  gmId: string;
  advId: string;
  inviteToken: string;
}

/** Alte → neue IDs beim Übernehmen eines Abenteuers. */
export function idMap() {
  const map = new Map<string, string>();
  const remember = (old: string, id: string) => void map.set(old, id);
  return {
    remember,
    remap: (old: string | null): string | null => (old ? (map.get(old) ?? null) : null),
    fresh: (old: string): string => {
      const id = newId();
      remember(old, id);
      return id;
    },
  };
}
export type IdMap = ReturnType<typeof idMap>;

export async function importAdventure(
  db: Db,
  dataDir: string,
  gmId: string,
  zip: Uint8Array,
  inviteToken: string,
): Promise<string> {
  const entries = safeUnzip(zip);
  const raw = entries['adventure.json'];
  if (!raw) throw new ImportError('importMissingJson');
  let parsed: ExportData;
  try {
    const data = exportSchema.parse(JSON.parse(strFromU8(raw)));
    // Eigene Klassen usw. nach denselben Regeln wie im Editor.
    const compendium = data.compendium.map((e) =>
      isBuildKind(e.kind) ? { ...cleanData(e), id: e.id } : e,
    );
    parsed = { ...data, compendium };
  } catch {
    throw new ImportError('importUnknownFormat');
  }

  const advId = newId();
  const ids = idMap();
  const dir = path.join(dataDir, 'uploads', advId);
  fs.mkdirSync(dir, { recursive: true });
  try {
    await writeImport(db, dataDir, { gmId, advId, inviteToken }, parsed, entries, ids);
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
  return advId;
}

async function writeImport(
  db: Db,
  dataDir: string,
  target: ImportTarget,
  parsed: ExportData,
  entries: ZipEntries,
  ids: IdMap,
): Promise<void> {
  const { advId } = target;
  const { fresh, remember } = ids;
  // Dateien zuerst schreiben (außerhalb der Transaktion, da asynchron); Bilder werden erneut geprüft.
  const assetRows: AssetRow[] = [];
  for (const a of parsed.assets) {
    const buf = zipEntry(entries, a.file);
    if (!buf) continue;
    if (a.kind === 'image') {
      const row = await unpackImage(dataDir, advId, entries, a);
      if (!row) continue;
      remember(a.id, row.id);
      assetRows.push(row);
    } else if (a.kind === 'pdf') {
      const cover = zipEntry(entries, a.cover);
      // Unlesbares überspringen: Das Handout behält Titel und Text.
      if (!cover || !isPdf(buf)) continue;
      const row = await writePdfFiles(dataDir, {
        adventureId: advId,
        id: newId(),
        name: a.name,
        data: buf,
        cover,
        ...(a.tags && { tags: a.tags }),
      });
      remember(a.id, row.id);
      assetRows.push(row);
    } else {
      if (assetKindForMime(a.mime) !== 'audio') continue;
      const id = fresh(a.id);
      const file = `${advId}/${id}${path
        .extname(a.file)
        .replace(/[^.a-z0-9]/gi, '')
        .slice(0, 6)}`;
      fs.writeFileSync(assetPath(dataDir, file), buf);
      assetRows.push({
        id,
        adventureId: advId,
        kind: 'audio',
        name: a.name,
        mime: a.mime,
        file,
        thumb: null,
        width: null,
        height: null,
        tags: a.tags ?? [],
      });
    }
  }

  insertAdventure(db, target, parsed, assetRows, ids);
}

/** Schreibt ein Abenteuer mit neuen IDs in die Datenbank (Dateien liegen schon bereit). */
export function insertAdventure(
  db: Db,
  { gmId, advId, inviteToken }: ImportTarget,
  source: ExportData,
  assetRows: readonly AssetRow[],
  { fresh, remap }: IdMap,
): void {
  const now = Date.now();
  const audioIds = new Set(assetRows.filter((r) => r.kind === 'audio').map((r) => r.id));
  const imageIds = new Set(assetRows.filter((r) => r.kind === 'image').map((r) => r.id));
  const imageFile = (old: string): string | null => {
    const id = remap(old);
    return id && imageIds.has(id) ? id : null;
  };
  const parsed = mapImagesIn(source, imageFile);
  const audioFile = (old: string): string | null => {
    const id = remap(old);
    return id && audioIds.has(id) ? id : null;
  };
  const { templates, templateOf } = importTemplates(parsed.adventure.sheetTemplates ?? []);
  tx(db, () => {
    db.prepare(
      'INSERT INTO adventures (id, gm_id, name, invite_token, game_time, calendar, party, shops, quests, boundaries, sheet_templates, schedule, player_rights, foe_knowledge, edition, auto_hp, soundboard, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      advId,
      gmId,
      parsed.adventure.name,
      inviteToken,
      JSON.stringify(parsed.adventure.time ?? {}),
      JSON.stringify(parsed.adventure.calendar ?? {}),
      JSON.stringify(normalizeParty(parsed.adventure.party ?? {})),
      JSON.stringify((parsed.adventure.shops ?? []).map((s) => ({ ...s, open: false }))),
      JSON.stringify(parsed.adventure.quests ?? []),
      JSON.stringify(parsed.adventure.boundaries ?? []),
      JSON.stringify(templates),
      JSON.stringify(
        parsed.adventure.schedule ? { ...parsed.adventure.schedule, answers: {} } : null,
      ),
      JSON.stringify(normalizeRights(parsed.adventure.rights ?? {})),
      importedKnowledge(parsed.adventure.foeKnowledge),
      normalizeEdition(parsed.adventure.edition),
      JSON.stringify({ mode: normalizeAutoHp(parsed.adventure.autoHp), since: now }),
      JSON.stringify(remapSoundboard(parsed.adventure.soundboard ?? [], audioFile)),
      now,
    );
    for (const r of assetRows) insertAssetRow(db, r);
    const regionIds = newRegionIds(parsed.scenes);
    const buildings = new Map<string, string>();
    const buildingId = (old: string): string => {
      const id = buildings.get(old) ?? newId();
      buildings.set(old, id);
      return id;
    };
    // Vor den Szenen: deren Kartennotizen verweisen auf Handouts.
    for (const h of parsed.handouts) {
      db.prepare(
        'INSERT INTO handouts (id, adventure_id, title, body, asset_id, visibility, folder, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(h.id),
        advId,
        h.title,
        h.body,
        remap(h.assetId),
        h.visibility === 'some' ? 'none' : h.visibility,
        h.folder,
        now,
      );
    }
    const handoutIds = new Set(parsed.handouts.map((h) => h.id));
    const handoutOf = (old: string | null) => (old && handoutIds.has(old) ? remap(old) : null);
    // Ebenso Zufallstabellen: Überlandkarten würfeln darauf ihre Begegnungen.
    for (const rt of parsed.rollTables) {
      db.prepare(
        'INSERT INTO roll_tables (id, adventure_id, name, rows, dice, images, once, used, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(rt.id),
        advId,
        rt.name,
        JSON.stringify(rt.rows),
        rt.dice,
        JSON.stringify(rt.images.map(remap)),
        rt.once ? 1 : 0,
        JSON.stringify(rt.used),
        now,
      );
    }
    const tableIds = new Set(parsed.rollTables.map((rt) => rt.id));
    const tableOf = (old: string) => (tableIds.has(old) ? remap(old) : null);
    for (const s of parsed.scenes) {
      const props = remapProps(s.props ?? [], imageFile);
      const ids: Record<LeverKind, Map<string, string> | undefined> = {
        door: new Map((s.doors ?? []).flatMap((d) => (d.id ? [[d.id, newId()] as const] : []))),
        light: new Map((s.lights ?? []).map((l) => [l.id, newId()])),
        region: regionIds.get(s.id),
      };
      const idIn = (kind: LeverKind, old: string) => ids[kind]?.get(old);
      db.prepare(
        'INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size, grid_offset_x, grid_offset_y, grid_visible, grid_type, grid_distance, grid_unit, sort, fog, darkness, daylight, weather, particles, walls, doors, dark_zones, regions, pins, loot, props, lights, mood, layout, building, floor, folder, travel, crawl, zones) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(s.id),
        advId,
        s.name,
        remap(s.mapAssetId),
        s.mapWidth,
        s.mapHeight,
        s.gridSize,
        s.gridOffsetX ?? 0,
        s.gridOffsetY ?? 0,
        s.gridVisible ? 1 : 0,
        s.gridType ?? 'square',
        s.gridDistance ?? 1.5,
        s.gridUnit ?? 'm',
        s.sort,
        JSON.stringify(s.fog ?? EMPTY_FOG),
        s.darkness ?? 0,
        s.daylight ? 1 : 0,
        s.weather ?? 'none',
        s.particles ?? 'none',
        JSON.stringify(s.walls ?? []),
        JSON.stringify(
          (s.doors ?? []).map(({ id, ...d }) =>
            normalizeDoor({ ...d, id: (id && idIn('door', id)) || newId() }),
          ),
        ),
        // Bindung an Konzentration gilt nur im alten Abenteuer: Zonen kommen als SL-Zonen herein.
        JSON.stringify(
          (s.darkZones ?? []).map((z) => ({
            id: newId(),
            x: z.x,
            y: z.y,
            r: z.r,
            authorId: 'gm',
            concentration: null,
          })),
        ),
        JSON.stringify(importRegions(s.id, s.regions ?? [], regionIds, remap, idIn)),
        JSON.stringify(
          (s.pins ?? []).map((pin) => ({
            ...pin,
            id: newId(),
            handoutId: handoutOf(pin.handoutId),
          })),
        ),
        JSON.stringify(
          (s.loot ?? []).map((p) => ({
            ...p,
            id: newId(),
            rev: 0,
            items: p.items.map((it) => ({ ...it, id: newId() })),
          })),
        ),
        JSON.stringify(remapLevers(props, idIn).map((p) => ({ ...p, id: newId() }))),
        JSON.stringify((s.lights ?? []).map((l) => ({ ...l, id: idIn('light', l.id)! }))),
        JSON.stringify(remapMood(s.mood ?? EMPTY_MOOD, remap)),
        s.layout ? JSON.stringify(s.layout) : null,
        s.level ? buildingId(s.level.building) : null,
        s.level?.floor ?? 0,
        s.folder,
        s.travel ? JSON.stringify(remapTravel(s.travel, tableOf)) : null,
        s.crawl
          ? JSON.stringify({ ...s.crawl, tableId: s.crawl.tableId && tableOf(s.crawl.tableId) })
          : null,
        s.zones ? JSON.stringify(layoutZones(s.zones, newId)) : null,
      );
    }
    for (const t of parsed.tokens) {
      const sceneId = remap(t.sceneId);
      if (!sceneId) continue;
      db.prepare(
        'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, hp, hp_max, hp_temp, hp_visible, conditions, locked, light, burn, darkvision, blindsight, tremorsense, truesight, elevation, stance, knowledge, rideable, effects, breaks, looks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(t.id),
        advId,
        sceneId,
        t.name,
        remap(t.assetId),
        t.color,
        t.x,
        t.y,
        t.size,
        t.hidden ? 1 : 0,
        t.hp ?? null,
        t.hpMax ?? null,
        tempOrNull(t.hpTemp),
        t.hpVisible ? 1 : 0,
        JSON.stringify(t.conditions ?? []),
        t.locked ? 1 : 0,
        t.light ?? 0,
        t.burn ? JSON.stringify(t.burn) : null,
        t.darkvision ?? 0,
        t.blindsight ?? 0,
        t.tremorsense ?? 0,
        t.truesight ?? 0,
        t.elevation ?? 0,
        t.stance ?? 'none',
        importedKnowledge(t.knowledge),
        t.rideable ? 1 : 0,
        JSON.stringify(t.effects ?? []),
        JSON.stringify(t.breaks ?? []),
        looksColumn(t.looks && mapLookImages(t.looks, remap)),
      );
    }
    linkCarriers(db, new Map(parsed.tokens.map((t) => [remap(t.id), remap(t.carrier ?? null)])));
    for (const c of parsed.clocks) {
      db.prepare(
        'INSERT INTO clocks (id, adventure_id, name, segments, filled, visible, players_can_edit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(c.id),
        advId,
        c.name,
        c.segments,
        clampFilled(c.filled, c.segments),
        c.visible ? 1 : 0,
        c.playersCanEdit ? 1 : 0,
        now,
      );
    }
    for (const j of parsed.journal) {
      db.prepare(
        'INSERT INTO journal (id, adventure_id, title, body, edited_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(fresh(j.id), advId, j.title, j.body, j.editedBy, now);
    }
    // Erst alle Kennungen: Ein Eintrag kann auf einen Ort weiter unten zeigen.
    const loreIds = new Map(parsed.lore.map((e) => [e.id, fresh(e.id)]));
    const placeIds = new Set(parsed.lore.filter((e) => e.kind === 'place').map((e) => e.id));
    const placeOf = (old: string | null, self: string) =>
      old && old !== self && placeIds.has(old) ? loreIds.get(old)! : null;
    for (const e of parsed.lore)
      db.prepare(
        'INSERT INTO lore (id, adventure_id, kind, name, line, asset_id, place_id, day, gm_text, shown, folder, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        loreIds.get(e.id)!,
        advId,
        e.kind,
        e.name,
        e.line,
        e.assetId && imageFile(e.assetId),
        placeOf(e.placeId, e.id),
        e.day,
        e.gmText,
        e.shown ? 1 : 0,
        e.folder ?? '',
        JSON.stringify(e.remarks.map((r) => ({ id: newId(), ...r }))),
      );
    for (const r of parsed.houseRules)
      db.prepare(
        'INSERT INTO house_rules (id, adventure_id, title, body, shown) VALUES (?, ?, ?, ?, ?)',
      ).run(fresh(r.id), advId, r.title, r.body, r.shown ? 1 : 0);
    for (const { id, ...e } of parsed.compendium) {
      const entry = { ...e, assetId: remap(e.assetId) };
      db.prepare(
        'INSERT INTO compendium (id, adventure_id, kind, data, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run(fresh(id), advId, entry.kind, JSON.stringify(entry), now);
    }
    for (const e of parsed.encounters) {
      const sceneId = remap(e.sceneId);
      if (!sceneId) continue;
      // Eigene Monster bekommen neue IDs, eingebaute behalten ihre.
      const groups = e.groups.map((g) => ({
        ...g,
        entryId: remap(g.entryId) ?? g.entryId,
        assetId: remap(g.assetId),
      }));
      db.prepare(
        'INSERT INTO encounters (id, adventure_id, scene_id, name, groups, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(e.id ? fresh(e.id) : newId(), advId, sceneId, e.name, JSON.stringify(groups), now);
    }
    for (const d of parsed.decks) {
      db.prepare(
        'INSERT INTO decks (id, adventure_id, name, cards, pile, visible, players_can_draw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(d.id),
        advId,
        d.name,
        JSON.stringify(d.cards),
        JSON.stringify(validPile(d.pile, d.cards.length) ? d.pile : shuffledPile(d.cards.length)),
        d.visible ? 1 : 0,
        d.playersCanDraw ? 1 : 0,
        now,
      );
    }
    for (const d of parsed.drawings) {
      const sceneId = remap(d.sceneId);
      if (!sceneId) continue;
      db.prepare(
        'INSERT INTO drawings (id, adventure_id, scene_id, author_id, kind, points, color, width, text, gm_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(d.id),
        advId,
        sceneId,
        'gm',
        d.kind,
        JSON.stringify(d.points),
        d.color,
        d.width,
        d.text,
        d.gmOnly ? 1 : 0,
      );
    }
    for (const n of parsed.notes) {
      db.prepare(
        'INSERT INTO notes (id, adventure_id, title, body, scene_id, folder, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(fresh(n.id), advId, n.title, n.body, remap(n.sceneId), n.folder, now);
    }
    for (const c of parsed.characters) {
      db.prepare(
        'INSERT INTO characters (id, adventure_id, name, template_id, data, custom, quick_rolls, items, conditions, portrait, folder, sort, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        fresh(c.id),
        advId,
        c.name,
        templateOf(c.templateId),
        JSON.stringify(c.values),
        JSON.stringify(c.custom),
        JSON.stringify(c.quickRolls),
        JSON.stringify(c.items),
        JSON.stringify(c.conditions),
        remap(c.portrait ?? null),
        c.folder,
        c.sort ?? null,
        c.origin
          ? JSON.stringify({ ...c.origin, entryId: remap(c.origin.entryId) ?? c.origin.entryId })
          : null,
      );
    }
    // Verknüpfungen erst jetzt: Charaktere haben neue IDs.
    for (const t of parsed.tokens) {
      const tokenId = remap(t.id);
      const characterId = remap(t.characterId ?? null);
      if (tokenId && characterId)
        db.prepare('UPDATE tokens SET character_id = ? WHERE id = ?').run(characterId, tokenId);
    }
    importLive(db, advId, parsed, remap, templateOf);
    // Aus der Vorlage: Bausteine setzen ihre neuen IDs selbst ein.
    importPrefabs(db, advId, source.prefabs, { remap, templateOf, handoutOf });
    syncOwnRules(db, advId);
    // Ziele der Schritte haben erst jetzt alle ihre neuen IDs.
    db.prepare(
      'UPDATE adventures SET active_scene_id = ?, plan = ?, effect_templates = ? WHERE id = ?',
    ).run(
      remap(parsed.adventure.activeSceneId),
      JSON.stringify(remapPlan(parsed.adventure.plan ?? [], remap)),
      JSON.stringify(parsed.adventure.effectTemplates ?? []),
      advId,
    );
  });
  registerTemplates(advId, templates);
}
