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
import { insertCopy, type CopyRow as Row } from './tokenGroup';
import { ActionError } from './actions';

/**
 * Szene kopieren (nur SL): Karte, Raster, Nebel, Licht, Wände, Türen, Regionen, Objekte, Lichter,
 * Kartennotizen, Stimmung, Bauplan und SL-Zeichnungen; auf Wunsch auch NSC (mit eigenem Bogen, also eigenen LP)
 * und Begegnungen. Nicht dabei: Figuren und Begleiter der Spieler, Beschworenes, laufende Zauber,
 * der erkundete Nebel und die Zugehörigkeit zu einem Gebäude.
 */

type CopyMessage = Extract<ClientMessage, { type: 'scene.copy' }>;

interface Copied {
  scene: Scene;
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

/**
 * Regionen mit neuen IDs. Übergänge in andere Szenen (`outside`) bleiben, Treppen auf andere
 * Stockwerke entfallen: Die Kopie gehört nicht zum Gebäude.
 */
function copyRegions(regions: readonly Region[], outside: ReadonlySet<string>): Region[] {
  const ids = new Map(regions.map((r) => [r.id, newId()]));
  return regions.map((r) => ({
    ...r,
    id: ids.get(r.id)!,
    targetId:
      (r.targetId && (ids.get(r.targetId) ?? (outside.has(r.targetId) ? r.targetId : null))) ||
      null,
  }));
}

function copySceneRow(db: Db, advId: string, row: Row, name: string): string {
  const max = db
    .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
    .get(advId) as { m: number };
  // Dunkelheit von Spielern oder aus laufender Konzentration gehört zum Spielstand des Originals.
  const zones = json<DarkZone[]>(row.dark_zones, []).filter(
    (z) => z.authorId === 'gm' && !z.concentration,
  );
  return insertCopy(db, 'scenes', {
    ...row,
    name,
    sort: Number(max.m) + 1,
    building: null,
    floor: 0,
    doors: JSON.stringify(withNewIds(json<Door[]>(row.doors, []))),
    regions: JSON.stringify(
      copyRegions(json<Region[]>(row.regions, []), outsideRegions(db, advId, row)),
    ),
    pins: JSON.stringify(withNewIds(json<Pin[]>(row.pins, []))),
    loot: JSON.stringify(withNewIds(json<LootPile[]>(row.loot, []))),
    props: JSON.stringify(withNewIds(json<SceneProp[]>(row.props, []))),
    lights: JSON.stringify(withNewIds(json<SceneLight[]>(row.lights, []))),
    dark_zones: JSON.stringify(withNewIds(zones)),
    areas: '[]',
  });
}

/** Konzentration gehört zum laufenden Zauber des Originals; übrige Zustände bleiben. */
const calmConditions = (v: unknown): string =>
  JSON.stringify(json<string[]>(v, []).filter((c) => c !== 'concentrating'));

/** NSC samt Bogen kopieren; Namen bleiben. Liefert die neuen IDs. */
function copyNpcs(
  db: Db,
  advId: string,
  from: string,
  to: string,
): { tokenIds: string[]; sheetIds: string[] } {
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
  const sheets = new Map<string, string>();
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
    }),
  );
  return { tokenIds, sheetIds: [...sheets.values()] };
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

function copyScene(db: Db, advId: string, msg: CopyMessage): Copied {
  return tx(db, () => {
    const row = db
      .prepare('SELECT * FROM scenes WHERE id = ? AND adventure_id = ?')
      .get(msg.id, advId) as Row | undefined;
    if (!row) throw new ActionError('notFound', { what: 'scene' });
    const id = copySceneRow(db, advId, row, msg.name);
    const npcs = msg.npcs ? copyNpcs(db, advId, msg.id, id) : { tokenIds: [], sheetIds: [] };
    const encounterIds = msg.npcs ? copyEncounters(db, advId, msg.id, id) : [];
    const drawingIds = copyDrawings(db, advId, msg.id, id);
    return {
      scene: getOne(db, 'scenes', toScene, id, advId)!,
      characters: npcs.sheetIds.map((x) => getOne(db, 'characters', toCharacter, x, advId)!),
      tokens: npcs.tokenIds.map((x) => getOne(db, 'tokens', toToken, x, advId)!),
      drawings: drawingIds.map((x) => getOne(db, 'drawings', toDrawing, x, advId)!),
      encounters: encounterIds.map((x) => getOne(db, 'encounters', toEncounter, x, advId)!),
    };
  });
}

/** Kopiert die Szene und verteilt sie; die aktive Szene bleibt. Spieler erfahren davon nichts. */
export function handleSceneCopy(
  { db, rooms, adv }: { db: Db; rooms: Rooms; adv: Pick<AdventureRow, 'id'> },
  msg: CopyMessage,
): void {
  const c = copyScene(db, adv.id, msg);
  rooms.broadcastCreated(adv.id, 'scene', c.scene);
  for (const x of c.characters) rooms.broadcastCreated(adv.id, 'character', x);
  for (const x of c.tokens) rooms.broadcastCreated(adv.id, 'token', x);
  for (const x of c.drawings) rooms.broadcastCreated(adv.id, 'drawing', x);
  for (const x of c.encounters) rooms.broadcastCreated(adv.id, 'encounter', x);
}
