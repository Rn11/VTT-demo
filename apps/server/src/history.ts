import {
  HISTORY_LIMIT,
  LOOT_MAX,
  SENSES,
  hasRefs,
  type ClientMessage,
  type HistoryState,
  type LootPile,
  type Pin,
  type Token,
} from '@vtt/shared';
import { keepUnknown } from './knowledge';
import type { Db } from './db';
import { getAdventure, getOne, parseJson, toDrawing, toScene, toToken } from './repo';
import { cleanSceneMood } from './sceneMood';
import { cleanPinHandouts } from './pinHandouts';
import { cleanProps } from './props';
import { settleDaylight } from './daylight';
import type { Conn, Rooms } from './rooms';
import { ActionError, serverCtx } from './actions';
import { ridersOn, setCarrier } from './carry';
import { announceFloorChange } from './floors';
import { matchForm } from './forms';
import { syncCombatName } from './looks';
import { passTime, rewindTime, type ClockStep } from './rewind';
import { linkedTokens } from './hplink';
import { carryTorch } from './torches';
import { followZones } from './zones';

/**
 * Rückgängig/Wiederholen für die Spielleitung (wie Owlbear Rodeo): Vor jeder Kartenänderung
 * merkt sich der Server die betroffene Szene samt Figuren und Zeichnungen; danach bleiben nur
 * die tatsächlich geänderten Zeilen als Schritt. Rückgängig schreibt diese Zeilen zurück und
 * merkt sich den Stand davor als Wiederholen-Schritt (und umgekehrt).
 *
 * Reisen stellen außerdem die Uhr vor: Der Schritt nimmt die Zeit samt ihren Folgen mit (rewind.ts).
 *
 * Beute steht nicht im Schritt, sonst käme Genommenes doppelt zurück. Nur was ein Baustein mitgebracht
 * hat, geht mit ihm weg, und zwar so, wie es dann noch daliegt.
 *
 * Bewusst nicht: Lebenspunkte und Zustände (hängen am Bogen, Kampf, Konzentration), Würfe,
 * Chat, Kampfablauf. Die Liste lebt im Speicher (Neustart = leer).
 */

type Row = Record<string, unknown>;
type Table = 'tokens' | 'drawings';
const TABLES: readonly Table[] = ['tokens', 'drawings'];

/** Szenenspalten, die ein Schritt zurückschreibt (keine Sortierung, Dunkelzonen, Bauplan). */
const SCENE_COLUMNS = [
  'name',
  'map_asset_id',
  'map_width',
  'map_height',
  'grid_size',
  'grid_offset_x',
  'grid_offset_y',
  'grid_visible',
  'grid_type',
  'grid_distance',
  'grid_unit',
  'fog',
  'walls',
  'doors',
  'darkness',
  'daylight',
  'weather',
  'particles',
  'regions',
  'pins',
  'props',
  'lights',
  'mood',
  'travel',
  'crawl',
  'zones',
] as const;

/** Ein Schritt: Stand vor der Änderung (null = Zeile gab es noch nicht). */
export interface HistoryEntry {
  sceneId: string;
  scene: Row | null;
  rows: Record<Table, [string, Row | null][]>;
  /** Szene jeder Figur nach dem Schritt: ging sie seither woanders hin, bleibt sie dort. */
  tokenScenes: Map<string, string>;
  /** Bilder jeder Figur nach dem Schritt (Spalte `looks`): seither umgeschaltet, bleibt es dabei. */
  tokenLooks: Map<string, unknown>;
  /** Figuren, deren Lichtquelle der Schritt selbst beendet hat (SL stellt Licht von Hand). */
  lights: ReadonlySet<string>;
  /** Spielzeit, die der Schritt vorstellte; `seconds` allein = beim Wiederholen neu vergehen lassen. */
  clock: ClockStep | Pick<ClockStep, 'seconds' | 'toll'> | null;
  /** Beute eines Bausteins: diese IDs entfernen bzw. diese Behälter wieder hinlegen. */
  loot: { remove: readonly string[]; add: readonly LootPile[] };
}

interface Snapshot {
  sceneId: string;
  scene: Row;
  rows: Record<Table, Map<string, Row>>;
}

interface Stacks {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  /** Figur wird gerade gezogen: Stand vor dem ersten Zwischenschritt. */
  drags: Map<string, Snapshot>;
  /** Spielzeit, die die laufende Aktion vorgestellt hat. */
  clock: ClockStep | null;
  /** Beute, die die laufende Aktion mit einem Baustein hingelegt hat (IDs). */
  loot: readonly string[];
}

const stacks = new Map<string, Stacks>();

function stacksOf(advId: string): Stacks {
  let s = stacks.get(advId);
  if (!s) stacks.set(advId, (s = { undo: [], redo: [], drags: new Map(), clock: null, loot: [] }));
  return s;
}

/** Laufende Aktion hat die Uhr vorgestellt: gehört zu ihrem Schritt. */
export function noteClock(advId: string, clock: ClockStep | null): void {
  stacksOf(advId).clock = clock;
}

/** Laufende Aktion hat Beute mit einem Baustein hingelegt: gehört zu ihrem Schritt. */
export function noteLoot(advId: string, ids: readonly string[]): void {
  stacksOf(advId).loot = ids;
}

export function historyState(advId: string): HistoryState {
  const s = stacks.get(advId);
  return { undo: s?.undo.length ?? 0, redo: s?.redo.length ?? 0 };
}

/** Kartennotizen in gemerkten Ständen anpassen (Verweise nach dem Umbenennen, refRename.ts). */
export function rewriteHistoryPins(advId: string, change: (pins: Pin[]) => Pin[]): void {
  const s = stacks.get(advId);
  if (!s) return;
  const rewrite = (entry: HistoryEntry): HistoryEntry => {
    const pins = entry.scene?.pins;
    if (typeof pins !== 'string' || !hasRefs(pins)) return entry;
    const next = JSON.stringify(change(parseJson<Pin[]>(pins, [])));
    return { ...entry, scene: { ...entry.scene, pins: next } };
  };
  s.undo = s.undo.map(rewrite);
  s.redo = s.redo.map(rewrite);
}

/**
 * Figuren (`ids`) haben mit ihrem Bogen den Besitzer gewechselt: Ein älterer Schritt nimmt das nicht
 * zurück. Gilt auch für Figuren, die es gerade nur noch in der Liste gibt (gelöscht, zurückgenommen).
 */
export function handOverInHistory(
  advId: string,
  ids: ReadonlySet<string>,
  before: { id: string; ownerPlayerId: string | null },
  owner: string | null,
): void {
  const s = stacks.get(advId);
  if (!s) return;
  const follows = (id: string, row: Row) =>
    ids.has(id) ||
    (row.character_id === before.id && (row.owner_player_id ?? null) === before.ownerPlayerId);
  const change = (entry: HistoryEntry): HistoryEntry => {
    const tokens = entry.rows.tokens.map(([id, row]): [string, Row | null] => [
      id,
      row && follows(id, row) ? { ...row, owner_player_id: owner } : row,
    ]);
    return { ...entry, rows: { ...entry.rows, tokens } };
  };
  s.undo = s.undo.map(change);
  s.redo = s.redo.map(change);
}

/** Liste vergessen (Tests, gelöschtes Abenteuer). */
export function clearHistory(advId: string): void {
  stacks.delete(advId);
}

const same = (a: Row | null | undefined, b: Row | null | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const pick = (r: Row): Row => Object.fromEntries(SCENE_COLUMNS.map((c) => [c, r[c]]));

function sceneRow(db: Db, advId: string, sceneId: string): Row | null {
  const r = db
    .prepare('SELECT * FROM scenes WHERE id = ? AND adventure_id = ?')
    .get(sceneId, advId) as Row | undefined;
  return r ? pick(r) : null;
}

function tableRows(db: Db, table: Table, sceneId: string): Map<string, Row> {
  const list = db.prepare(`SELECT * FROM ${table} WHERE scene_id = ?`).all(sceneId) as Row[];
  return new Map(list.map((r) => [String(r.id), { ...r }]));
}

function snapshot(db: Db, advId: string, sceneId: string): Snapshot | null {
  const scene = sceneRow(db, advId, sceneId);
  if (!scene) return null;
  return {
    sceneId,
    scene,
    rows: {
      tokens: tableRows(db, 'tokens', sceneId),
      drawings: tableRows(db, 'drawings', sceneId),
    },
  };
}

/** Zeile einer Figur, egal auf welcher Szene. */
function tokenRow(db: Db, advId: string, id: string): Row | null {
  const r = db.prepare('SELECT * FROM tokens WHERE id = ? AND adventure_id = ?').get(id, advId);
  return r ? { ...(r as Row) } : null;
}

/** Nur die Zeilen, die sich seit `before` geändert haben (alter Stand). */
function diff(
  db: Db,
  advId: string,
  before: Snapshot,
  clock: ClockStep | null,
  lootIds: readonly string[],
): HistoryEntry | null {
  const scene = sceneRow(db, advId, before.sceneId);
  if (!scene) return null;
  const rows = { tokens: [], drawings: [] } as HistoryEntry['rows'];
  for (const table of TABLES) {
    const now = tableRows(db, table, before.sceneId);
    const old = before.rows[table];
    // Verschwundene Beschwörung: Ihr Bogen ist mit weg, zurück kommt sie nur mit der Uhr.
    const lost = (id: string) =>
      !!old.get(id)?.summon && !now.has(id) && !clock?.changes.tables.tokens[id]?.gone;
    for (const id of new Set([...old.keys(), ...now.keys()]))
      if (!same(old.get(id), now.get(id)) && !lost(id)) rows[table].push([id, old.get(id) ?? null]);
  }
  const sceneChanged = !same(before.scene, scene);
  if (!sceneChanged && !rows.tokens.length && !rows.drawings.length && !lootIds.length) return null;
  const tokenScenes = new Map<string, string>();
  const tokenLooks = new Map<string, unknown>();
  for (const [id] of rows.tokens) {
    const now = tokenRow(db, advId, id);
    if (now) tokenScenes.set(id, String(now.scene_id));
    if (now) tokenLooks.set(id, now.looks ?? null);
  }
  // Mit der Uhr erloschen: kommt auch mit ihr zurück.
  const lights = new Set(
    rows.tokens.flatMap(([id, old]) =>
      !clock && old?.burn && !tokenRow(db, advId, id)?.burn ? [id] : [],
    ),
  );
  const oldScene = sceneChanged ? before.scene : null;
  const loot = { remove: lootIds, add: [] };
  return {
    ...{ sceneId: before.sceneId, scene: oldScene, rows, tokenScenes, tokenLooks },
    ...{ lights, clock, loot },
  };
}

const HP_FIELDS = ['hp', 'hpMax', 'hpTemp', 'conditions', 'characterId'] as const;

/** Szene, die eine SL-Aktion verändert (null = Aktion wird nicht gemerkt). */
function sceneOf(db: Db, advId: string, msg: ClientMessage): string | null {
  const tokenScene = (id: string): string | null => {
    const r = db
      .prepare('SELECT scene_id FROM tokens WHERE id = ? AND adventure_id = ?')
      .get(id, advId) as { scene_id: string } | undefined;
    return r ? String(r.scene_id) : null;
  };
  switch (msg.type) {
    case 'zones.save':
      return msg.sceneId;
    case 'scene.update':
      return msg.id;
    case 'fog.update':
    case 'walls.update':
    case 'door.toggle':
    case 'door.update':
    case 'token.create':
    case 'drawing.clear':
    case 'region.save':
    case 'region.remove':
    case 'pin.save':
    case 'pin.remove':
    case 'pin.reveal':
    case 'prop.add':
    case 'prop.copy':
    case 'prop.update':
    case 'prop.order':
    case 'prop.remove':
    case 'prop.use':
    case 'light.use':
    case 'light.add':
    case 'light.update':
    case 'light.remove':
    case 'token.paste':
    case 'mapGroup.move':
    case 'mapGroup.update':
    case 'mapGroup.delete':
    case 'mapGroup.paste':
    case 'prefab.place':
    case 'travel.update':
    case 'travel.paint':
    case 'travel.go':
    case 'crawl.update':
      return msg.sceneId;
    case 'token.deleteMany':
    case 'knowledge.set':
      return msg.ids.map(tokenScene).find((s) => s !== null) ?? null;
    case 'token.mount':
      return msg.ids.map(tokenScene).find((s) => s !== null) ?? null;
    case 'token.moveMany':
      return msg.moves.map((m) => tokenScene(m.id)).find((s) => s !== null) ?? null;
    case 'token.move':
    case 'token.elevate':
    case 'token.look':
    case 'token.looks':
    case 'token.look.add':
    case 'token.look.edit':
    case 'token.look.remove':
    case 'floor.token':
      return tokenScene(msg.id);
    case 'token.update':
      // LP, Zustände und Bogen-Verknüpfung hängen an Bogen und Kampf: nicht zurücknehmen.
      return HP_FIELDS.some((k) => msg[k] !== undefined) ? null : tokenScene(msg.id);
    case 'token.delete': {
      // Beschworene Figuren nehmen Bogen und Kampfeintrag mit: nicht wiederherstellbar.
      const r = db.prepare('SELECT summon FROM tokens WHERE id = ?').get(msg.id) as
        { summon: string | null } | undefined;
      return r?.summon ? null : tokenScene(msg.id);
    }
    case 'npc.create':
      return msg.place?.sceneId ?? null;
    case 'character.place':
    case 'drawing.create':
      return getAdventure(db, advId)?.activeSceneId ?? null;
    case 'drawing.delete': {
      const r = db
        .prepare('SELECT scene_id FROM drawings WHERE id = ? AND adventure_id = ?')
        .get(msg.id, advId) as { scene_id: string } | undefined;
      return r ? String(r.scene_id) : null;
    }
    default:
      return null;
  }
}

function sendState(rooms: Rooms, advId: string): void {
  const state = historyState(advId);
  for (const c of rooms.connections(advId))
    if (c.viewer.role === 'gm') rooms.send(c, { type: 'history', ...state });
}

function push(list: HistoryEntry[], entry: HistoryEntry): void {
  list.push(entry);
  if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
}

/**
 * Laufender Stand einer Figur (Kampf, Zauber): beim Zurückschreiben unverändert lassen, sonst
 * kämen z. B. beendete Auren oder Schaden einer Zauberfläche mit der alten Stelle zurück.
 */
const LIVE_COLUMNS: readonly string[] = [
  'hp',
  'hp_temp',
  'conditions',
  'buffs',
  'breaks',
  'effects',
  'areas',
  'summon',
];

/** Licht läuft mit, solange vorher oder jetzt eine Lichtquelle abbrennt (torches.ts). */
const liveColumns = (now: Row, old: Row): readonly string[] =>
  now.burn || old.burn ? [...LIVE_COLUMNS, 'light', 'burn'] : LIVE_COLUMNS;

/** Seither die Gestalt gewechselt (forms.ts): Aussehen, Größe und Sinne von heute behalten. */
const formColumns = (now: Row, old: Row): readonly string[] =>
  (now.own_look ?? null) === (old.own_look ?? null)
    ? []
    : [
        ...['own_look', 'asset_id', 'size', 'hp_max', ...SENSES],
        // Das gezeigte Bild gehört zum Aussehen darunter: samt Name von heute.
        ...((now.looks ?? null) === (old.looks ?? null) ? [] : ['looks', 'name']),
      ];

/**
 * Porträts ändern sich am Verlauf vorbei (Spieler laden selbst hoch): Hatte die Figur damals kein
 * Bild und trägt jetzt das Porträt ihres Charakters, bleibt es. Ein inzwischen gelöschtes Bild kommt
 * nicht zurück; dann gilt das Porträt, sonst das jetzige Bild.
 */
function liveImage(db: Db, row: Row, now: Row | undefined): Row {
  const known =
    row.asset_id &&
    db.prepare('SELECT 1 FROM assets WHERE id = ?').get(String(row.asset_id)) !== undefined;
  if (known) return row;
  // Ein anderes Bild als das Grundbild trägt nie das Porträt.
  if (toToken(row).looks?.shown) return { ...row, asset_id: null };
  const sheet = row.character_id
    ? (db.prepare('SELECT portrait FROM characters WHERE id = ?').get(String(row.character_id)) as
        { portrait: string | null } | undefined)
    : undefined;
  const portrait = sheet?.portrait ?? null;
  if (row.asset_id) return { ...row, asset_id: portrait ?? now?.asset_id ?? null };
  const worn =
    portrait !== null && now?.asset_id === portrait && now.character_id === row.character_id;
  return worn ? { ...row, asset_id: portrait } : row;
}

/** Ein inzwischen gelöschtes Kartenbild kommt nicht zurück; dann bleibt die jetzige Karte. */
function liveMap(db: Db, sceneId: string, old: Row): Row {
  const id = old.map_asset_id;
  if (!id || db.prepare('SELECT 1 FROM assets WHERE id = ?').get(String(id))) return old;
  const now = db
    .prepare('SELECT map_asset_id, map_width, map_height FROM scenes WHERE id = ?')
    .get(sceneId) as Row;
  return { ...old, ...now };
}

/** Zeile zurückschreiben (Spaltennamen stammen aus der Datenbank selbst). */
function writeRow(db: Db, table: Table, id: string, old: Row | null, ownsLight = false): void {
  if (!old) {
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    return;
  }
  const exists = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
  const row = table === 'tokens' ? liveImage(db, old, exists) : old;
  const skip =
    exists && table === 'tokens'
      ? [...(ownsLight ? LIVE_COLUMNS : liveColumns(exists, row)), ...formColumns(exists, row)]
      : [];
  const cols = Object.keys(row).filter((c) => c !== 'id' && !skip.includes(c));
  const values = cols.map((c) => row[c] as string | number | null);
  if (exists) {
    const set = cols.map((c) => `"${c}" = ?`).join(', ');
    db.prepare(`UPDATE ${table} SET ${set} WHERE id = ?`).run(...values, id);
  } else {
    const names = ['id', ...cols].map((c) => `"${c}"`).join(', ');
    const marks = ['?', ...cols.map(() => '?')].join(', ');
    db.prepare(`INSERT INTO ${table} (${names}) VALUES (${marks})`).run(id, ...values);
  }
}

/** Alte Zeile, aber ohne die Figur von einem Stockwerk zurückzuholen, auf das sie später ging. */
function keepFloor(row: Row | null, now: Row | null, expected: string | undefined): Row | null {
  if (!row || !now || expected === undefined || String(now.scene_id) === expected) return row;
  const { scene_id, x, y, elevation, carrier } = now;
  return { ...row, scene_id, x, y, elevation, carrier };
}

/** Alte Zeile, aber mit dem Bild, das der Besitzer (oder ein Bogenwechsel) seither gewählt hat. */
function keepLook(row: Row | null, now: Row | null, expected: unknown): Row | null {
  if (!row || !now || expected === undefined || (now.looks ?? null) === expected) return row;
  const { looks, name, size, asset_id } = now;
  return { ...row, looks, name, size, asset_id };
}

/** Beute eines Bausteins wegnehmen oder wieder hinlegen; liefert den Gegenschritt. */
function planLoot(db: Db, advId: string, entry: HistoryEntry) {
  const now = getOne(db, 'scenes', toScene, entry.sceneId, advId)?.loot ?? [];
  const gone = new Set(entry.loot.remove);
  const add = entry.loot.add.filter((p) => !now.some((x) => x.id === p.id));
  if (now.length + add.length > LOOT_MAX) throw new ActionError('tooManyLoot');
  return {
    next: [...now.filter((p) => !gone.has(p.id)), ...add],
    inverse: { remove: add.map((p) => p.id), add: now.filter((p) => gone.has(p.id)) },
  };
}

const movesLoot = ({ loot }: HistoryEntry): boolean => loot.remove.length + loot.add.length > 0;

/** Schritt anwenden; liefert den Gegenschritt (Stand davor). */
function apply(db: Db, rooms: Rooms, advId: string, step: HistoryEntry): HistoryEntry {
  // Verschwundene Beschwörung: Bogen und Kampfeintrag fehlen, die Figur allein käme als Geist.
  const tokens = step.rows.tokens.filter(([id, row]) => !row?.summon || tokenRow(db, advId, id));
  const entry: HistoryEntry = { ...step, rows: { ...step.rows, tokens } };
  const now = snapshot(db, advId, entry.sceneId);
  if (!now) throw new ActionError('undoStale');
  const tokenRows = entry.rows.tokens.map(([id, row]): [string, Row | null] => [
    id,
    keepLook(
      keepFloor(row, tokenRow(db, advId, id), entry.tokenScenes.get(id)),
      tokenRow(db, advId, id),
      entry.tokenLooks.get(id),
    ),
  ]);
  const writes = { ...entry.rows, tokens: tokenRows };
  keepUnknown(
    db,
    advId,
    tokenRows.flatMap(([id, row]) => (row ? [] : [id])),
  );
  const loot = planLoot(db, advId, entry);
  const inverse: HistoryEntry = {
    loot: loot.inverse,
    sceneId: entry.sceneId,
    lights: entry.lights,
    clock: null,
    tokenScenes: new Map(
      tokenRows.flatMap(([id, row]) => (row ? [[id, String(row.scene_id)] as const] : [])),
    ),
    tokenLooks: new Map(
      tokenRows.flatMap(([id, row]) => (row ? [[id, row.looks ?? null] as const] : [])),
    ),
    scene: entry.scene ? now.scene : null,
    rows: {
      // Figur kann inzwischen auf einem anderen Stockwerk stehen.
      tokens: entry.rows.tokens.map(([id]) => [
        id,
        now.rows.tokens.get(id) ?? tokenRow(db, advId, id),
      ]),
      drawings: entry.rows.drawings.map(([id]) => [id, now.rows.drawings.get(id) ?? null]),
    },
  };
  // Platzieren zurücknehmen: mitgewanderte Fackel zurück an eine andere Figur des Charakters.
  const torches = { db, rooms, advId };
  for (const [id, row] of tokenRows) {
    const t = row ? null : getOne(db, 'tokens', toToken, id, advId);
    if (!t?.burn || !t.characterId) continue;
    const other = linkedTokens(db, advId, t.characterId).filter((x) => x.id !== id);
    if (other.length) carryTorch(torches, t.characterId, other.at(-1)!.id);
  }
  const was = getOne(db, 'scenes', toScene, entry.sceneId, advId);
  let followers: Token[] = [];
  db.exec('BEGIN');
  try {
    if (entry.scene) {
      const set = SCENE_COLUMNS.map((c) => `"${c}" = ?`).join(', ');
      const scene = liveMap(db, entry.sceneId, entry.scene);
      const values = SCENE_COLUMNS.map((c) => scene[c] as string | number | null);
      db.prepare(`UPDATE scenes SET ${set} WHERE id = ?`).run(...values, entry.sceneId);
      // Inzwischen gelöschte Titel, Handouts und Bilder nicht zurückholen.
      cleanSceneMood(db, advId, entry.sceneId);
      cleanPinHandouts(db, advId, entry.sceneId);
      cleanProps(db, advId, entry.sceneId);
      // Die Uhr lief weiter: Außenszenen bekommen das Licht von jetzt, nicht das von damals.
      settleDaylight(db, advId);
    }
    if (movesLoot(entry))
      db.prepare('UPDATE scenes SET loot = ? WHERE id = ?').run(
        JSON.stringify(loot.next),
        entry.sceneId,
      );
    for (const table of TABLES)
      for (const [id, row] of writes[table]) writeRow(db, table, id, row, entry.lights.has(id));
    for (const [id] of tokenRows) {
      const t = getOne(db, 'tokens', toToken, id, advId);
      if (!t) continue;
      matchForm(db, advId, t);
      // Spieler können seither andersherum aufgesessen sein: kein Kreis.
      // Träger nicht mit zurückgekommen (Beschwörung): steht allein.
      const alone = t.carrier && !tokenRow(db, advId, t.carrier);
      if (alone || (t.carrier && ridersOn({ db, advId }, t).some((r) => r.id === t.carrier)))
        setCarrier({ db }, id, null);
    }
    // Ohne Karte: Wer seither dazukam, zieht mit seiner Gruppe um.
    const next = getOne(db, 'scenes', toScene, entry.sceneId, advId);
    if (entry.scene && was && next)
      followers = followZones({ db, advId }, was, next, new Set(tokenRows.map(([id]) => id)));
    db.exec('COMMIT');
  } catch {
    // z. B. verknüpfter Bogen inzwischen gelöscht (Fremdschlüssel).
    db.exec('ROLLBACK');
    throw new ActionError('undoStale');
  }
  // Platzieren wiederholen: Fackel wandert wieder mit, statt sich zu verdoppeln.
  for (const [id, row] of tokenRows)
    if (row?.burn && row.character_id && !inverse.rows.tokens.find(([x]) => x === id)?.[1])
      carryTorch(torches, String(row.character_id), id);
  broadcast(db, rooms, advId, entry, inverse, now);
  for (const t of followers) rooms.broadcastEntity(advId, 'token', t);
  for (const [id, was] of inverse.rows.tokens)
    if (was && (was.looks ?? null) !== (tokenRow(db, advId, id)?.looks ?? null))
      syncCombatName({ db, rooms, advId }, toToken(was));
  return inverse;
}

function broadcast(
  db: Db,
  rooms: Rooms,
  advId: string,
  entry: HistoryEntry,
  inverse: HistoryEntry,
  was: Snapshot,
): void {
  if (entry.scene || movesLoot(entry)) {
    const sc = getOne(db, 'scenes', toScene, entry.sceneId, advId);
    if (sc) rooms.broadcastEntity(advId, 'scene', sc);
  }
  const before = new Map(inverse.rows.tokens);
  for (const [id] of entry.rows.tokens) {
    const t = getOne(db, 'tokens', toToken, id, advId);
    const old = before.get(id);
    if (t && old && String(old.scene_id) !== t.sceneId)
      announceFloorChange({ db, rooms, advId }, toToken(old), t);
    else if (t) rooms.broadcastEntity(advId, 'token', t);
    else rooms.broadcastRemove(advId, 'token', id);
  }
  for (const [id] of entry.rows.drawings) {
    const d = getOne(db, 'drawings', toDrawing, id, advId);
    const old = was.rows.drawings.get(id);
    if (d && old) rooms.broadcastChanged(advId, 'drawing', toDrawing(old), d);
    else if (d) rooms.broadcastCreated(advId, 'drawing', d);
    else if (old) rooms.broadcastRemoveVisible(advId, 'drawing', toDrawing(old));
  }
}

/** Schritt samt Spielzeit: Uhr erst zurück, dann die Karte; beim Wiederholen andersherum. */
function applyStep(db: Db, rooms: Rooms, advId: string, entry: HistoryEntry): HistoryEntry {
  const { clock } = entry;
  if (!clock) return apply(db, rooms, advId, entry);
  const ctx = serverCtx(db, rooms, advId);
  if (!ctx || !sceneRow(db, advId, entry.sceneId)) throw new ActionError('undoStale');
  if ('changes' in clock) {
    rewindTime(ctx, clock);
    const { changes: _changes, stash: _stash, ...again } = clock;
    return { ...apply(db, rooms, advId, entry), clock: again };
  }
  const inverse = apply(db, rooms, advId, entry);
  return { ...inverse, clock: passTime(ctx, clock.seconds, clock.toll) };
}

function step(db: Db, rooms: Rooms, advId: string, dir: 'undo' | 'redo'): void {
  const s = stacksOf(advId);
  const from = dir === 'undo' ? s.undo : s.redo;
  const to = dir === 'undo' ? s.redo : s.undo;
  s.drags.clear();
  const entry = from.pop();
  if (!entry) throw new ActionError(dir === 'undo' ? 'nothingToUndo' : 'nothingToRedo');
  try {
    push(to, applyStep(db, rooms, advId, entry));
  } finally {
    sendState(rooms, advId);
  }
}

/**
 * Führt eine Aktion aus und merkt sich SL-Kartenänderungen. `run` ist die eigentliche Aktion.
 * Nimmt außerdem `history.undo`/`history.redo` entgegen.
 */
export function withHistory(
  db: Db,
  rooms: Rooms,
  conn: Conn,
  msg: ClientMessage,
  run: () => void,
): void {
  const advId = conn.adventureId;
  const isGm = conn.viewer.role === 'gm';
  if (msg.type === 'history.undo' || msg.type === 'history.redo') {
    if (!isGm) throw new ActionError('forbidden');
    return step(db, rooms, advId, msg.type === 'history.undo' ? 'undo' : 'redo');
  }
  const sceneId = isGm ? sceneOf(db, advId, msg) : null;
  if (!sceneId) return run();
  const s = stacksOf(advId);
  const dragId = msg.type === 'token.move' ? msg.id : null;
  // Begonnenes Ziehen gilt nur, solange nichts anderes dazwischenkam (sonst veraltet).
  const pending = dragId ? s.drags.get(dragId) : undefined;
  s.drags.clear();
  const before = (pending?.sceneId === sceneId && pending) || snapshot(db, advId, sceneId);
  if (!before) return run();
  s.clock = null;
  s.loot = [];
  run();
  // Zwischenstände beim Ziehen: erst das Loslassen wird ein Schritt.
  if (dragId && msg.type === 'token.move' && msg.drag) {
    s.drags.set(dragId, before);
    return;
  }
  const entry = diff(db, advId, before, s.clock, s.loot);
  if (!entry) return;
  push(s.undo, entry);
  s.redo = [];
  sendState(rooms, advId);
}

/** Beim Verbinden: aktueller Stand an die SL. */
export function sendHistory(rooms: Rooms, conn: Conn): void {
  if (conn.viewer.role === 'gm')
    rooms.send(conn, { type: 'history', ...historyState(conn.adventureId) });
}
