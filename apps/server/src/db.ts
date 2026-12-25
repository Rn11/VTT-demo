import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { backupBeforeUpgrade, pruneUpgradeBackups } from './backup';

export type Db = DatabaseSync;

export function newId(bytes = 12): string {
  return randomBytes(bytes).toString('base64url');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS gm_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  gm_id TEXT NOT NULL REFERENCES gm_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS adventures (
  id TEXT PRIMARY KEY,
  gm_id TEXT NOT NULL REFERENCES gm_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  invite_token TEXT NOT NULL UNIQUE,
  active_scene_id TEXT,
  audio TEXT NOT NULL DEFAULT '{}',
  combat TEXT NOT NULL DEFAULT '{}',
  concentration TEXT NOT NULL DEFAULT '{}',
  game_time TEXT NOT NULL DEFAULT '{}',
  calendar TEXT NOT NULL DEFAULT '{}',
  party TEXT NOT NULL DEFAULT '{}',
  item_offers TEXT NOT NULL DEFAULT '[]',
  shops TEXT NOT NULL DEFAULT '[]',
  plan TEXT NOT NULL DEFAULT '[]',
  quests TEXT NOT NULL DEFAULT '[]',
  schedule TEXT NOT NULL DEFAULT 'null',
  session_poll TEXT NOT NULL DEFAULT 'null',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS co_gms (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  code TEXT UNIQUE,
  token TEXT UNIQUE,
  expires_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  file TEXT NOT NULL,
  thumb TEXT,
  width INTEGER,
  height INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scenes (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  map_asset_id TEXT,
  map_width INTEGER NOT NULL DEFAULT 2000,
  map_height INTEGER NOT NULL DEFAULT 1400,
  grid_size INTEGER NOT NULL DEFAULT 70,
  grid_visible INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  asset_id TEXT,
  color TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  size REAL NOT NULL DEFAULT 1,
  hidden INTEGER NOT NULL DEFAULT 0,
  owner_player_id TEXT
);
CREATE TABLE IF NOT EXISTS handouts (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  asset_id TEXT,
  visibility TEXT NOT NULL DEFAULT 'none',
  player_ids TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  scene_id TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  template_id TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  custom TEXT NOT NULL DEFAULT '[]',
  quick_rolls TEXT NOT NULL DEFAULT '[]',
  items TEXT NOT NULL DEFAULT '[]',
  conditions TEXT NOT NULL DEFAULT '[]',
  owner_player_id TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  text TEXT NOT NULL,
  roll TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS clocks (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  segments INTEGER NOT NULL,
  filled INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  players_can_edit INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS journal (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  edited_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sheet_log (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  cause TEXT NOT NULL,
  changes TEXT NOT NULL,
  public_changes TEXT NOT NULL,
  undo TEXT,
  elsewhere INTEGER NOT NULL DEFAULT 0,
  gm_only INTEGER NOT NULL DEFAULT 0,
  undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sheet_log_character ON sheet_log(character_id, at);
CREATE TABLE IF NOT EXISTS player_notes (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_player_notes_player ON player_notes(player_id);
CREATE TABLE IF NOT EXISTS lore (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  line TEXT NOT NULL DEFAULT '',
  asset_id TEXT,
  place_id TEXT,
  day INTEGER,
  gm_text TEXT NOT NULL DEFAULT '',
  shown INTEGER NOT NULL DEFAULT 0,
  player_ids TEXT NOT NULL DEFAULT '[]',
  folder TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_lore_adventure ON lore(adventure_id);
CREATE TABLE IF NOT EXISTS house_rules (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  shown INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_house_rules_adventure ON house_rules(adventure_id);
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cards TEXT NOT NULL,
  pile TEXT NOT NULL,
  visible INTEGER NOT NULL DEFAULT 1,
  players_can_draw INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS roll_tables (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rows TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_adv ON messages(adventure_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tokens_scene ON tokens(scene_id);
CREATE TABLE IF NOT EXISTS drawings (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  points TEXT NOT NULL,
  color TEXT NOT NULL,
  width REAL NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  gm_only INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_drawings_scene ON drawings(scene_id);
CREATE TABLE IF NOT EXISTS compendium (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compendium_adv ON compendium(adventure_id);
CREATE TABLE IF NOT EXISTS explored (
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  PRIMARY KEY (scene_id, player_id)
);
CREATE TABLE IF NOT EXISTS macro_bars (
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  viewer TEXT NOT NULL,
  slots TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (adventure_id, viewer)
);
CREATE TABLE IF NOT EXISTS encounters (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  groups TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_encounters_adv ON encounters(adventure_id);
CREATE TABLE IF NOT EXISTS prefabs (
  id TEXT PRIMARY KEY,
  adventure_id TEXT NOT NULL REFERENCES adventures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prefabs_adv ON prefabs(adventure_id);
`;

/** Datenordner je Datenbank: Löschen eines Bogens räumt auch dessen Porträtdatei weg. */
const dataDirs = new WeakMap<Db, string>();

export function dataDirOf(db: Db): string {
  const dir = dataDirs.get(db);
  if (dir === undefined) throw new Error('Datenbank ohne Datenordner');
  return dir;
}

/** Tabellen mit Spalten, dazu Indizes und Trigger. */
function structure(db: Db): Set<string> {
  const objects = db
    .prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")
    .all() as { type: string; name: string }[];
  const columnsOf = (table: string) =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  return new Set(
    objects.flatMap(({ type, name }) => [
      `${type} ${name}`,
      ...(type === 'table' ? columnsOf(name).map((c) => `${name}.${c}`) : []),
    ]),
  );
}

/** Vergleicht mit einer frisch angelegten Datenbank: So fällt jeder Umbau auf, auch ein künftiger. */
function needsUpgrade(db: Db): boolean {
  const has = structure(db);
  if (has.size === 0) return false;
  const fresh = new DatabaseSync(':memory:');
  try {
    buildSchema(fresh);
    return [...structure(fresh)].some((part) => !has.has(part));
  } finally {
    fresh.close();
  }
}

function buildSchema(db: Db): void {
  db.exec(SCHEMA);
  migrate(db);
}

/** Ganz oder gar nicht: Bricht der Umbau ab, bleibt die Datenbank, wie sie war. */
function upgrade(db: Db, backupDir: string): void {
  let copy: string | null;
  try {
    copy = backupBeforeUpgrade(db, backupDir);
  } catch (cause) {
    throw new Error(
      `Sicherung vor dem Umbau der Datenbank fehlgeschlagen (${backupDir}). Nichts geändert.`,
      { cause },
    );
  }
  try {
    tx(db, () => buildSchema(db));
  } catch (err) {
    // Datenbank unverändert, Kopie überflüssig: sonst füllt ein Neustart in Schleife die Platte.
    if (copy) fs.rmSync(copy, { force: true });
    throw err;
  }
  console.log(`Datenbank umgebaut. Sicherung des alten Stands: ${copy}`);
  pruneUpgradeBackups(backupDir);
}

export function openDb(dataDir: string, backupDir = path.join(dataDir, 'backups')): Db {
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'vtt.sqlite'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  if (needsUpgrade(db)) upgrade(db, backupDir);
  else buildSchema(db);
  watchSheets(db);
  dataDirs.set(db, dataDir);
  return db;
}

/** Fügt eine Spalte hinzu, falls sie in einer älteren Datenbank noch fehlt. */
function ensureColumn(db: Db, table: string, column: string, ddl: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

function migrate(db: Db): void {
  ensureColumn(db, 'messages', 'character_name', 'character_name TEXT');
  ensureColumn(db, 'messages', 'target', 'target INTEGER');
  ensureColumn(db, 'messages', 'i18n', 'i18n TEXT');
  ensureColumn(db, 'messages', 'whisper_to', 'whisper_to TEXT');
  ensureColumn(db, 'messages', 'attack', 'attack TEXT');
  ensureColumn(db, 'messages', 'save', 'save TEXT');
  ensureColumn(db, 'messages', 'reactions', 'reactions TEXT');
  ensureColumn(db, 'messages', 'check_req', 'check_req TEXT');
  // Angewendeter Schaden und was zum Zurücknehmen nötig ist (hpUndo.ts).
  ensureColumn(db, 'messages', 'hp', 'hp TEXT');
  ensureColumn(db, 'messages', 'hp_undo', 'hp_undo TEXT');
  // Heilender Wurf: Ziele und wer die Punkte schon hat (heal.ts).
  ensureColumn(db, 'messages', 'heal', 'heal TEXT');
  // Womit Inspiration bzw. Glücksmarke den Wurf neu bewerten (reroll.ts).
  ensureColumn(db, 'messages', 'reroll', 'reroll TEXT');
  // Echte Würfel eines angesagten Angriffs bis zur Verteidigung (percentCombat.ts), nie an Clients.
  ensureColumn(db, 'messages', 'hand', 'hand TEXT');
  // Bild an Ereigniskarten; Würfel und Bilder der Zufallstabellen (tables.ts).
  ensureColumn(db, 'messages', 'image', 'image TEXT');
  ensureColumn(db, 'roll_tables', 'dice', "dice TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'roll_tables', 'images', "images TEXT NOT NULL DEFAULT '[]'");
  // Ziehen ohne Zurücklegen: Schalter und abgehakte Zeilen.
  ensureColumn(db, 'roll_tables', 'once', 'once INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'roll_tables', 'used', "used TEXT NOT NULL DEFAULT '[]'");
  // Aufgeteilte Gruppe: Spieler, die den Eintrag lesen dürfen (NULL = alle).
  ensureColumn(db, 'messages', 'audience', 'audience TEXT');
  // Attributswurf für die Charaktererstellung schon verbraucht.
  ensureColumn(db, 'messages', 'roll_used', 'roll_used INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'players', 'rejoin_code', 'rejoin_code TEXT');
  ensureColumn(db, 'scenes', 'grid_type', "grid_type TEXT NOT NULL DEFAULT 'square'");
  ensureColumn(db, 'tokens', 'hp', 'hp INTEGER');
  ensureColumn(db, 'tokens', 'hp_max', 'hp_max INTEGER');
  ensureColumn(db, 'tokens', 'hp_temp', 'hp_temp INTEGER');
  ensureColumn(db, 'tokens', 'hp_visible', 'hp_visible INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'tokens', 'conditions', "conditions TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'tokens', 'locked', 'locked INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'tokens', 'character_id', 'character_id TEXT');
  ensureColumn(db, 'scenes', 'grid_distance', 'grid_distance REAL NOT NULL DEFAULT 1.5');
  ensureColumn(db, 'scenes', 'grid_unit', "grid_unit TEXT NOT NULL DEFAULT 'm'");
  // Rasterversatz: bestehende Szenen beginnen wie bisher an der Kartenecke.
  ensureColumn(db, 'scenes', 'grid_offset_x', 'grid_offset_x REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'scenes', 'grid_offset_y', 'grid_offset_y REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'scenes', 'fog', `fog TEXT NOT NULL DEFAULT '{"enabled":false,"shapes":[]}'`);
  for (const table of ['handouts', 'notes', 'scenes', 'characters', 'lore'])
    ensureColumn(db, table, 'folder', "folder TEXT NOT NULL DEFAULT ''");
  // Personen und Orte für einzelne Spieler.
  ensureColumn(db, 'lore', 'player_ids', "player_ids TEXT NOT NULL DEFAULT '[]'");
  // NULL = nicht von Hand sortiert (nach Namen).
  ensureColumn(db, 'characters', 'sort', 'sort INTEGER');
  ensureColumn(db, 'characters', 'quick_rolls', "quick_rolls TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'characters', 'items', "items TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'characters', 'conditions', "conditions TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'weather', "weather TEXT NOT NULL DEFAULT 'none'");
  ensureColumn(db, 'scenes', 'particles', "particles TEXT NOT NULL DEFAULT 'none'");
  ensureColumn(db, 'scenes', 'walls', "walls TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'doors', "doors TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'dark_zones', "dark_zones TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'regions', "regions TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'pins', "pins TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'loot', "loot TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'props', "props TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'scenes', 'lights', "lights TEXT NOT NULL DEFAULT '[]'");
  // Stockwerke (floors.ts): Gebäude und Etage; Figurenhöhe in Feldern.
  ensureColumn(db, 'scenes', 'building', 'building TEXT');
  ensureColumn(db, 'scenes', 'floor', 'floor INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'tokens', 'elevation', 'elevation REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'scenes', 'mood', "mood TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'scenes', 'layout', 'layout TEXT');
  ensureColumn(db, 'scenes', 'darkness', 'darkness REAL NOT NULL DEFAULT 0');
  // Überlandkarte (travel.ts): NULL = keine Reise-Einstellungen.
  ensureColumn(db, 'scenes', 'travel', 'travel TEXT');
  // Erkundungsrunden (crawl.ts): Einstellungen je Szene, laufender Stand je Abenteuer.
  ensureColumn(db, 'scenes', 'crawl', 'crawl TEXT');
  ensureColumn(db, 'adventures', 'crawl', 'crawl TEXT');
  // Szene ohne Karte (zones.ts): Gruppen als JSON, NULL = Szene mit Karte.
  ensureColumn(db, 'scenes', 'zones', 'zones TEXT');
  ensureColumn(db, 'scenes', 'daylight', 'daylight INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'tokens', 'light', 'light REAL NOT NULL DEFAULT 0');
  // Abbrennende Lichtquelle (torches.ts).
  ensureColumn(db, 'tokens', 'burn', 'burn TEXT');
  ensureColumn(db, 'tokens', 'stance', "stance TEXT NOT NULL DEFAULT 'none'");
  ensureColumn(db, 'tokens', 'darkvision', 'darkvision REAL NOT NULL DEFAULT 0');
  for (const sense of ['blindsight', 'tremorsense', 'truesight'])
    ensureColumn(db, 'tokens', sense, `${sense} REAL NOT NULL DEFAULT 0`);
  ensureColumn(db, 'adventures', 'combat', "combat TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'scenes', 'areas', "areas TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'tokens', 'areas', "areas TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'tokens', 'buffs', "buffs TEXT NOT NULL DEFAULT '[]'");
  // Zustände, die Schaden oder Wachrütteln beendet (breaks.ts).
  ensureColumn(db, 'tokens', 'breaks', "breaks TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'concentration', "concentration TEXT NOT NULL DEFAULT '{}'");
  // Beschwörungen (Vertrauter, Tiere, Spirituelle Waffe) und Begleiter am Bogen.
  ensureColumn(db, 'tokens', 'summon', 'summon TEXT');
  ensureColumn(db, 'characters', 'companion_of', 'companion_of TEXT');
  // Kompendium-Eintrag eines Monsterbogens samt Stand beim Setzen (refresh.ts).
  ensureColumn(db, 'characters', 'origin', 'origin TEXT');
  // Reiten, Tragen, Fahrzeuge (carry.ts): Verweis ohne Fremdschlüssel, sonst scheitert das
  // Wiederherstellen gelöschter Träger; der Auslöser setzt Getragene ab.
  ensureColumn(db, 'tokens', 'carrier', 'carrier TEXT');
  ensureColumn(db, 'tokens', 'rideable', 'rideable INTEGER NOT NULL DEFAULT 0');
  db.exec(`CREATE TRIGGER IF NOT EXISTS tokens_carrier_gone AFTER DELETE ON tokens BEGIN
    UPDATE tokens SET carrier = NULL WHERE carrier = OLD.id;
  END`);
  // Schlagworte der Bibliothek (storage.ts).
  ensureColumn(db, 'assets', 'tags', "tags TEXT NOT NULL DEFAULT '[]'");
  // Eigenes Porträt (portrait.ts).
  ensureColumn(db, 'characters', 'portrait', 'portrait TEXT');
  // Angenommene Gestalt samt eigenem Bogen, eigenes Aussehen der Figur (forms.ts).
  ensureColumn(db, 'characters', 'form', 'form TEXT');
  ensureColumn(db, 'tokens', 'own_look', 'own_look TEXT');
  // Weitere Bilder einer Figur (looks.ts).
  ensureColumn(db, 'tokens', 'looks', 'looks TEXT');
  // Spielzeit (gametime.ts).
  ensureColumn(db, 'adventures', 'game_time', "game_time TEXT NOT NULL DEFAULT '{}'");
  // Kalender der Spielwelt samt Einträgen (calendar.ts).
  ensureColumn(db, 'adventures', 'calendar', "calendar TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'adventures', 'party', "party TEXT NOT NULL DEFAULT '{}'");
  // Offene Angebote zwischen Charakteren (offers.ts).
  ensureColumn(db, 'adventures', 'item_offers', "item_offers TEXT NOT NULL DEFAULT '[]'");
  // Händler samt Sortiment (shops.ts).
  ensureColumn(db, 'adventures', 'shops', "shops TEXT NOT NULL DEFAULT '[]'");
  // Eigene Effekte an Figuren und ihre Vorlagen (effects.ts).
  ensureColumn(db, 'tokens', 'effects', "effects TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'effect_templates', "effect_templates TEXT NOT NULL DEFAULT '[]'");
  // Ablaufplan der SL und Aufgaben der Gruppe (plan.ts).
  ensureColumn(db, 'adventures', 'plan', "plan TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'quests', "quests TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'schedule', "schedule TEXT NOT NULL DEFAULT 'null'");
  ensureColumn(db, 'adventures', 'session_poll', "session_poll TEXT NOT NULL DEFAULT 'null'");
  // Rechte der Spieler und Zuschauer (rights.ts).
  ensureColumn(db, 'adventures', 'player_rights', "player_rights TEXT NOT NULL DEFAULT '{}'");
  // Was Spieler über Gegner wissen (knowledge.ts): je Figur, für neue Gegner, verborgene Namen im Protokoll.
  ensureColumn(db, 'tokens', 'knowledge', "knowledge TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'adventures', 'foe_knowledge', "foe_knowledge TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'messages', 'masked', 'masked TEXT');
  // Gesprochene Sprache und wer sie verstand (languages.ts).
  ensureColumn(db, 'messages', 'language', 'language TEXT');
  // Spiel angehalten (pause.ts).
  ensureColumn(db, 'adventures', 'scene_audio', "scene_audio TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'adventures', 'soundboard', "soundboard TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'paused', 'paused INTEGER NOT NULL DEFAULT 0');
  // Regelstand für D&D 5e (edition.ts): Bestehende bleiben auf 2014.
  ensureColumn(db, 'adventures', 'edition', "edition TEXT NOT NULL DEFAULT '2014'");
  // Schaden von selbst buchen (booking.ts): Schalter samt Beginn; je Nachricht, was gebucht ist und ob sie wartet.
  ensureColumn(db, 'adventures', 'auto_hp', "auto_hp TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'messages', 'booked', 'booked TEXT');
  ensureColumn(db, 'messages', 'booking', 'booking INTEGER NOT NULL DEFAULT 0');
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_messages_booking ON messages(adventure_id) WHERE booking = 1',
  );
  // Ausschnitt und Drehung des Tisch-Bildschirms (tableScreen.ts).
  ensureColumn(db, 'adventures', 'table_view', "table_view TEXT NOT NULL DEFAULT '{}'");
  // Linien und Schleier, offene X-Karte (safety.ts).
  ensureColumn(db, 'adventures', 'boundaries', "boundaries TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'adventures', 'safety_card', "safety_card TEXT NOT NULL DEFAULT 'null'");
  // Eigene Bogen-Vorlagen (sheetTemplates.ts).
  ensureColumn(db, 'adventures', 'sheet_templates', "sheet_templates TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'players', 'spectator', 'spectator INTEGER NOT NULL DEFAULT 0');
  // Heute nicht dabei / vertreten (standIn.ts).
  ensureColumn(db, 'players', 'absence', 'absence TEXT');
  // Seit wann das gilt: Es endet nach dem Abend, der danach gespielt wurde.
  ensureColumn(db, 'players', 'absence_at', 'absence_at INTEGER');
  // Ausnahmen je Spieler (rights.ts); leer = wie Gruppe.
  ensureColumn(db, 'players', 'rights', "rights TEXT NOT NULL DEFAULT '{}'");
  // Gruppe aufteilen: eigene Szene je Spieler (NULL = folgt der aktiven Szene).
  ensureColumn(db, 'players', 'scene_id', 'scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL');
}

/**
 * Stand der Spielerbögen vor der ersten Änderung einer Aktion, egal wer sie schreibt (sheetLog.ts).
 * Nur für diese Verbindung: steht nicht in der Datei, Sicherungen kennen es nicht.
 */
function watchSheets(db: Db): void {
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS sheet_before (
    id TEXT PRIMARY KEY, adventure_id TEXT, at INTEGER, name TEXT, data TEXT, custom TEXT,
    quick_rolls TEXT, items TEXT, conditions TEXT, form TEXT
  );
  CREATE TEMP TRIGGER IF NOT EXISTS sheet_before_update
  AFTER UPDATE OF name, data, custom, quick_rolls, items, conditions, form ON characters
  WHEN OLD.owner_player_id IS NOT NULL BEGIN
    INSERT OR IGNORE INTO sheet_before VALUES (OLD.id, OLD.adventure_id,
      CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), OLD.name, OLD.data, OLD.custom,
      OLD.quick_rolls, OLD.items, OLD.conditions, OLD.form);
  END`);
}

/** Führt `fn` in einer Transaktion aus. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
