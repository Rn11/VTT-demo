import {
  MAX_ENCOUNTERS,
  type Character,
  type ClientMessage,
  type DarkZone,
  type Door,
  type Drawing,
  type Encounter,
  type LootPile,
  type Pin,
  type Region,
  remapLevers,
  type LeverKind,
  type SceneProp,
  type SceneLight,
  type Scene,
  type Token,
} from '@vtt/shared';
import { newId, tx, type Db } from './db';
import {
  getOne,
  parseJson,
  toCharacter,
  toDrawing,
  toEncounter,
  toScene,
  toToken,
  type AdventureRow,
} from './repo';
import type { Rooms } from './rooms';
import { linkCarriers } from './carry';
import { insertCopy, type CopyRow as Row } from './tokenGroup';
import { ActionError } from './actions';

/**
 * Szene kopieren (nur SL): Karte, Raster, Nebel, Licht, Wände, Türen, Regionen, Objekte, Lichter,
 * Kartennotizen, Stimmung, Bauplan und SL-Zeichnungen; auf Wunsch auch NSC (mit eigenem Bogen, also eigenen LP)
 * und Begegnungen. Nicht dabei: Figuren und Begleiter der Spieler, Beschworenes, laufende Zauber,
 * der erkundete Nebel und die Zugehörigkeit zu einem Gebäude. Mit `floors` kommen weitere
 * Stockwerke mit; die Kopien bilden ein eigenes Gebäude mit eigenen Treppen.
 */

type CopyMessage = Extract<ClientMessage, { type: 'scene.copy' }>;

interface Copied {
  scenes: Scene[];
  characters: Character[];
  tokens: Token[];
  drawings: Drawing[];
  encounters: Encounter[];
}

const json = <T>(v: unknown, fallback: T): T => parseJson<T>(v, fallback);
const withNewIds = <T extends { id: string }>(list: readonly T[]): T[] =>
  list.map((x) => ({ ...x, id: newId() }));

/** Regionen der übrigen Szenen ohne die Stockwerke desselben Gebäudes. */
function outsideRegions(db: Db, advId: string, row: Row): Set<string> {
  const rows = db
    .prepare(
      `SELECT regions FROM scenes
       WHERE adventure_id = ? AND id <> ? AND (building IS NULL OR building IS NOT ?)`,
    )
    .all(advId, row.id!, row.building!) as Row[];
  return new Set(rows.flatMap((r) => json<Region[]>(r.regions, []).map((x) => x.id)));
}

/** Neue IDs aller Regionen der kopierten Szenen: So führen Treppen zwischen den Kopien weiter. */
const newRegionIds = (rows: readonly Row[]): Map<string, string> =>
  new Map(rows.flatMap((r) => json<Region[]>(r.regions, []).map((x) => [x.id, newId()] as const)));

/**
 * Regionen mit neuen IDs. Übergänge in andere Szenen (`outside`) bleiben, Treppen auf nicht
 * mitkopierte Stockwerke entfallen: Die Kopie gehört nicht zum Gebäude.
 */
function copyRegions(
  regions: readonly Region[],
  ids: ReadonlyMap<string, string>,
  outside: ReadonlySet<string>,
): Region[] {
  return regions.map((r) => ({
    ...r,
    id: ids.get(r.id)!,
    targetId:
      (r.targetId && (ids.get(r.targetId) ?? (outside.has(r.targetId) ? r.targetId : null))) ||
      null,
  }));
}

interface RowCopy {
  row: Row;
  name: string;
  /** Neues Gebäude (null = die Kopie steht für sich). */
  building: string | null;
  regionIds: ReadonlyMap<string, string>;
}

function copySceneRow(db: Db, advId: string, copy: RowCopy): string {
  const { row, name, building, regionIds } = copy;
  const max = db
    .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
    .get(advId) as { m: number };
  // Dunkelheit von Spielern oder aus laufender Konzentration gehört zum Spielstand des Originals.
  const zones = json<DarkZone[]>(row.dark_zones, []).filter(
    (z) => z.authorId === 'gm' && !z.concentration,
  );
  const doors = json<Door[]>(row.doors, []);
  const lights = json<SceneLight[]>(row.lights, []);
  const newDoors = withNewIds(doors);
  const newLights = withNewIds(lights);
  const ids: Record<LeverKind, ReadonlyMap<string, string>> = {
    door: new Map(doors.map((d, i) => [d.id, newDoors[i]!.id])),
    light: new Map(lights.map((l, i) => [l.id, newLights[i]!.id])),
    region: regionIds,
  };
  const idOf = (kind: LeverKind, id: string) => ids[kind].get(id);
  const props = remapLevers(json<SceneProp[]>(row.props, []), idOf);
  const regions = remapLevers(json<Region[]>(row.regions, []), idOf);
  return insertCopy(db, 'scenes', {
    ...row,
    name,
    sort: Number(max.m) + 1,
    building,
    floor: building ? row.floor! : 0,
    doors: JSON.stringify(newDoors),
    regions: JSON.stringify(copyRegions(regions, regionIds, outsideRegions(db, advId, row))),
    pins: JSON.stringify(withNewIds(json<Pin[]>(row.pins, []))),
    loot: JSON.stringify(withNewIds(json<LootPile[]>(row.loot, []))),
    props: JSON.stringify(withNewIds(props)),
    lights: JSON.stringify(newLights),
    dark_zones: JSON.stringify(withNewIds(zones)),
    areas: '[]',
  });
}

/** Konzentration gehört zum laufenden Zauber des Originals; übrige Zustände bleiben. */
const calmConditions = (v: unknown): string =>
  JSON.stringify(json<string[]>(v, []).filter((c) => c !== 'concentrating'));

/**
 * NSC samt Bogen kopieren; Namen bleiben. Liefert die IDs der neuen Figuren; `sheets` (alter → neuer
 * Bogen) gilt für alle Stockwerke.
 */
function copyNpcs(
  db: Db,
  advId: string,
  from: string,
  to: string,
  sheets: Map<string, string>,
): string[] {
  const rows = db
    .prepare(
      `SELECT tokens.* FROM tokens LEFT JOIN characters ON characters.id = tokens.character_id
       WHERE tokens.scene_id = ? AND tokens.adventure_id = ? AND tokens.owner_player_id IS NULL
         AND tokens.summon IS NULL AND characters.owner_player_id IS NULL
         AND characters.companion_of IS NULL
       ORDER BY tokens.rowid`,
    )
    .all(from, advId) as Row[];
  // Teilen sich mehrere Figuren einen Bogen, teilen sich auch die Kopien einen.
  const sheetCopy = (id: string): string | null => {
    const known = sheets.get(id);
    if (known) return known;
    const sheet = db
      .prepare('SELECT * FROM characters WHERE id = ? AND adventure_id = ?')
      .get(id, advId) as Row | undefined;
    if (!sheet) return null;
    const copy = insertCopy(db, 'characters', {
      ...sheet,
      conditions: calmConditions(sheet.conditions),
    });
    sheets.set(id, copy);
    return copy;
  };
  const tokenIds = rows.map((row) =>
    insertCopy(db, 'tokens', {
      ...row,
      scene_id: to,
      character_id: row.character_id ? sheetCopy(String(row.character_id)) : null,
      conditions: calmConditions(row.conditions),
      buffs: '[]',
      areas: '[]',
      carrier: null,
    }),
  );
  // Reiter sitzen auch in der Kopie auf ihrem Reittier.
  const copies = new Map(rows.map((row, i) => [String(row.id), tokenIds[i]!]));
  linkCarriers(
    db,
    new Map(rows.map((row, i) => [tokenIds[i]!, copies.get(String(row.carrier)) ?? null])),
  );
  return tokenIds;
}

function copyEncounters(db: Db, advId: string, from: string, to: string): string[] {
  const rows = db
    .prepare('SELECT * FROM encounters WHERE scene_id = ? AND adventure_id = ? ORDER BY rowid')
    .all(from, advId) as Row[];
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM encounters WHERE adventure_id = ?')
    .get(advId) as { n: number };
  if (rows.length && Number(n) + rows.length > MAX_ENCOUNTERS)
    throw new ActionError('tooManyEncounters');
  return rows.map((row) =>
    insertCopy(db, 'encounters', { ...row, scene_id: to, updated_at: Date.now() }),
  );
}

function copyDrawings(db: Db, advId: string, from: string, to: string): string[] {
  const rows = db
    .prepare(
      "SELECT * FROM drawings WHERE scene_id = ? AND adventure_id = ? AND author_id = 'gm' ORDER BY rowid",
    )
    .all(from, advId) as Row[];
  return rows.map((row) => insertCopy(db, 'drawings', { ...row, scene_id: to }));
}

/** Zu kopierende Szenen mit ihren neuen Namen, in der Reihenfolge der Liste. */
function sourceRows(db: Db, advId: string, msg: CopyMessage): { row: Row; name: string }[] {
  const names = new Map([...(msg.floors ?? []), msg].map((s) => [s.id, s.name]));
  const sources = [...names].map(([id, name]) => {
    const row = db
      .prepare('SELECT * FROM scenes WHERE id = ? AND adventure_id = ?')
      .get(id, advId) as Row | undefined;
    if (!row) throw new ActionError('notFound', { what: 'scene' });
    return { row, name };
  });
  const building = sources[0]!.row.building;
  if (sources.length > 1 && sources.some((s) => !s.row.building || s.row.building !== building))
    throw new ActionError('notSameBuilding');
  return sources.sort((a, b) => Number(a.row.sort) - Number(b.row.sort));
}

function copyScenes(db: Db, advId: string, msg: CopyMessage): Copied {
  return tx(db, () => {
    const sources = sourceRows(db, advId, msg);
    const regionIds = newRegionIds(sources.map((s) => s.row));
    const building = sources.length > 1 ? newId() : null;
    const sheets = new Map<string, string>();
    const copies = sources.map(({ row, name }) => {
      const from = String(row.id);
      const id = copySceneRow(db, advId, { row, name, building, regionIds });
      return {
        id,
        tokenIds: msg.npcs ? copyNpcs(db, advId, from, id, sheets) : [],
        encounterIds: msg.npcs ? copyEncounters(db, advId, from, id) : [],
        drawingIds: copyDrawings(db, advId, from, id),
      };
    });
    const load = <T>(ids: string[], table: string, map: (r: Record<string, unknown>) => T): T[] =>
      ids.map((x) => getOne(db, table, map, x, advId)!);
    return {
      scenes: load(
        copies.map((c) => c.id),
        'scenes',
        toScene,
      ),
      characters: load([...sheets.values()], 'characters', toCharacter),
      tokens: load(
        copies.flatMap((c) => c.tokenIds),
        'tokens',
        toToken,
      ),
      drawings: load(
        copies.flatMap((c) => c.drawingIds),
        'drawings',
        toDrawing,
      ),
      encounters: load(
        copies.flatMap((c) => c.encounterIds),
        'encounters',
        toEncounter,
      ),
    };
  });
}

/** Kopiert Szene oder Gebäude und verteilt sie; die aktive Szene bleibt. Spieler erfahren davon nichts. */
export function handleSceneCopy(
  { db, rooms, adv }: { db: Db; rooms: Rooms; adv: Pick<AdventureRow, 'id'> },
  msg: CopyMessage,
): void {
  const c = copyScenes(db, adv.id, msg);
  for (const x of c.scenes) rooms.broadcastCreated(adv.id, 'scene', x);
  for (const x of c.characters) rooms.broadcastCreated(adv.id, 'character', x);
  for (const x of c.tokens) rooms.broadcastCreated(adv.id, 'token', x);
  for (const x of c.drawings) rooms.broadcastCreated(adv.id, 'drawing', x);
  for (const x of c.encounters) rooms.broadcastCreated(adv.id, 'encounter', x);
}
