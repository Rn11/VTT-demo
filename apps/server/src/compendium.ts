import { randomInt } from 'node:crypto';
import {
  COMPENDIUM_MAX,
  monsterQuickRolls,
  monsterSheetValues,
  monsterSize,
  builtinEntry,
  creatureQuickRolls,
  creatureSheetValues,
  percentSystem,
  localizeEntry,
  addEntryToItems,
  buildNamesOk,
  buildNameTaken,
  isBuildKind,
  rulebook,
  addToItems,
  addMonsterSpells,
  monsterSpells,
  sheetSpells,
  spellScroll,
  SHEET_ITEMS_MAX,
  rolledHp,
  type ClientMessage,
  type CompendiumData,
  type CatalogOptions,
  type CompendiumEntry,
  type Rng,
  type Rulebook,
  type SheetOrigin,
  type Stance,
} from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { newTokenKnowledge } from './knowledge';
import {
  editionOf,
  getAssetRow,
  getOne,
  toCharacter,
  toCompendium,
  toScene,
  toToken,
} from './repo';
import type { Viewer } from './visibility';
import type { Rooms } from './rooms';
import { ActionError, SHEET_MAX_CHARS } from './actions';
import { owns } from './standIn';
import { noteOrigins } from './refresh';
import { followBuildName } from './ownRules';

export type CompendiumMessage = Extract<ClientMessage, { type: `compendium.${string}` }>;

export interface CompendiumCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  /** Verknüpfte Figuren auf den Stand des Bogens bringen und `tokenId` verteilen. */
  syncTokens: (characterId: string, tokenId: string) => void;
  broadcastCharacter: (characterId: string) => void;
}

const serverRng: Rng = (sides) => randomInt(1, sides + 1);

/** Farbe neuer Monsterfiguren (dunkles Rot). */
const MONSTER_COLOR = '#8b2a2a';

const notFound = (): never => {
  throw new ActionError('notFound', { what: 'compendium' });
};

/** Eigene Klasse, Unterklasse, Volk oder Hintergrund: nur D&D 5e, ohne Werte von Gegenständen. */
function cleanBuild(d: CompendiumData): CompendiumData {
  if (d.build?.type !== d.kind) throw new ActionError('buildMissing');
  if (!buildNamesOk(d)) throw new ActionError('className');
  const { classes: _classes, ...rest } = d;
  return {
    ...rest,
    ...{ system: 'dnd5e', monster: null, creature: null, roll: '', level: null, uses: null },
  };
}

/** Monster und Bauteile für Charaktere brauchen ihre Angaben, alles andere hat keine. */
export function cleanData(input: CompendiumData): CompendiumData {
  if (isBuildKind(input.kind)) return cleanBuild(input);
  const { build: _b, classes, ...rest } = input;
  // Zauberlisten gibt es nur bei D&D 5e.
  const listed = rest.kind === 'spell' && rest.system === 'dnd5e' && classes?.length;
  const d: CompendiumData = { ...rest, ...(listed ? { classes: [...new Set(classes)] } : {}) };
  const isMonster = d.kind === 'monster';
  // Kreaturwerte nur mit Nicht-D&D-System (D&D-Monster brauchen echte Monsterwerte).
  if (isMonster && !d.monster && (!d.creature || d.system === 'dnd5e'))
    throw new ActionError('monsterMissing');
  // D&D-Werte gehen vor; Kreaturwerte nur bei anderen Systemen.
  const monster = isMonster ? d.monster : null;
  return {
    ...d,
    monster,
    creature: isMonster && !monster ? d.creature : null,
    system: monster ? 'dnd5e' : d.system,
  };
}

/** Eingebauter oder eigener Eintrag dieses Abenteuers. */
export function findEntry(db: Db, advId: string, id: string): CompendiumEntry | null {
  return builtinEntry(id) ?? getOne(db, 'compendium', toCompendium, id, advId);
}

/** „Goblin“, „Goblin 2“, … je nach vorhandenen Bögen gleichen Namens. */
function numberedName(db: Db, advId: string, base: string): string {
  const names = new Set(
    (
      db.prepare('SELECT name FROM characters WHERE adventure_id = ?').all(advId) as {
        name: string;
      }[]
    ).map((r) => String(r.name)),
  );
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

/** Prozentsysteme: Die TP der Kreatur sind auch ihr Maximum (für schwere Wunden). */
const withHpMax = (system: string, values: Record<string, string | number>) =>
  percentSystem(system) && values['hp'] !== undefined ? { hpMax: values['hp'], ...values } : values;

/** Eigene Einträge der SL: Ihre Zauber gehen den eingebauten vor. */
export function customEntries(db: Db, advId: string): CompendiumEntry[] {
  const rows = db
    .prepare('SELECT * FROM compendium WHERE adventure_id = ? ORDER BY rowid')
    .all(advId);
  return (rows as Record<string, unknown>[]).map(toCompendium);
}

/** Bögen erkennen eigenes Material am Namen, er muss darum eindeutig sein. */
function checkNameFree(db: Db, advId: string, d: CompendiumData, self?: string): void {
  if (!d.build) return;
  const others = customEntries(db, advId).filter((e) => e.id !== self);
  if (buildNameTaken(d, others)) throw new ActionError('buildNameTaken');
}

/** Regelbuch des Abenteuers: SRD samt eigenen Klassen, Völkern und Hintergründen. */
export const bookOf = (db: Db, advId: string): Rulebook => rulebook(customEntries(db, advId));

/** Woher die Zauber der Monster kommen: eigene Einträge, dann der Regelstand des Abenteuers. */
export const spellCatalog = (db: Db, advId: string): CatalogOptions => ({
  custom: customEntries(db, advId),
  edition: editionOf({ db, advId }),
});

/** Bogen (Vorlage, Werte, Zauber, Schnellwürfe, Größe) für ein Monster oder eine Kreatur. */
export function spawnSheet(e: CompendiumEntry, lang: 'de' | 'en', catalog: CatalogOptions) {
  if (e.monster) {
    const base = {
      values: monsterSheetValues(e.monster, lang === 'en' ? 'CR' : 'HG', lang),
      items: [],
      quickRolls: monsterQuickRolls(e.monster),
    };
    const spells = monsterSpells(e.monster, { ...catalog, lang });
    return {
      template: 'dnd5e',
      ...(spells ? addMonsterSpells(base, spells) : base),
      size: monsterSize(e.monster.type),
    };
  }
  if (e.creature)
    return {
      template: e.system,
      values: withHpMax(e.system, creatureSheetValues(e.creature)),
      items: [],
      quickRolls: creatureQuickRolls(e.system, e.creature),
      size: e.creature.size,
    };
  return null;
}

type GiveMessage = Extract<CompendiumMessage, { type: 'compendium.give' }>;

/**
 * Gegenstand/Zauber in einen Bogen legen. Ziel = Bogen oder Figur (→ verknüpfter Bogen).
 * Spieler nur in eigene Bögen; fremde/unsichtbare Ziele melden „nicht gefunden“ (kein Hinweis).
 */
function giveEntry(ctx: CompendiumCtx, msg: GiveMessage): void {
  const { db, advId, viewer } = ctx;
  const isGm = viewer.role === 'gm';
  const found = findEntry(db, advId, msg.entryId) ?? notFound();
  // Monster sind SL-Sache: Spieler erfahren nicht einmal, dass es den Eintrag gibt.
  if (found.kind === 'monster') {
    if (!isGm) notFound();
    throw new ActionError('notAnItem');
  }
  if (isBuildKind(found.kind)) throw new ActionError('notAnItem');
  let charId = msg.target.id;
  if (msg.target.kind === 'token') {
    const tok = getOne(db, 'tokens', toToken, msg.target.id, advId);
    if (!tok || (!isGm && tok.hidden)) throw new ActionError('notFound', { what: 'token' });
    if (!tok.characterId) throw new ActionError('noSheet');
    charId = tok.characterId;
  }
  const c = getOne(db, 'characters', toCharacter, charId, advId);
  if (!c || (!isGm && !owns(viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  const lang = msg.lang ?? 'de';
  const scroll = msg.scroll ? spellScroll(found, lang) : null;
  if (msg.scroll && !scroll) throw new ActionError('notAnItem');
  const items = scroll
    ? addToItems(c.items, scroll)
    : addEntryToItems(c.items, localizeEntry(found, lang));
  if (items.length > SHEET_ITEMS_MAX) throw new ActionError('tooManyItems');
  const json = JSON.stringify(items);
  if (json.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
  db.prepare('UPDATE characters SET items = ? WHERE id = ?').run(json, c.id);
  ctx.broadcastCharacter(c.id);
}

/** Zauber aus dem Bogentext in Knöpfe verwandeln; nur Bögen der Spielleitung. */
function readSpells(ctx: CompendiumCtx, characterId: string, lang: 'de' | 'en'): void {
  const { db, advId, viewer } = ctx;
  const c = getOne(db, 'characters', toCharacter, characterId, advId);
  if (!c || viewer.role !== 'gm') throw new ActionError('notFound', { what: 'character' });
  // Texte eigener Einträge gehören nicht ungefragt auf den Bogen eines Spielers.
  if (c.ownerPlayerId !== null) throw new ActionError('noMonsterSpells');
  if (c.form) throw new ActionError('formActive');
  const spells = sheetSpells(c, { ...spellCatalog(db, advId), lang });
  if (!spells?.items.length) throw new ActionError('noMonsterSpells');
  const next = addMonsterSpells(c, spells);
  if (next.items.length > SHEET_ITEMS_MAX) throw new ActionError('tooManyItems');
  const items = JSON.stringify(next.items);
  const data = JSON.stringify(next.values);
  if (items.length > SHEET_MAX_CHARS || data.length > SHEET_MAX_CHARS)
    throw new ActionError('sheetTooLarge');
  db.prepare('UPDATE characters SET items = ?, data = ?, quick_rolls = ? WHERE id = ?').run(
    items,
    data,
    JSON.stringify(next.quickRolls),
    c.id,
  );
  ctx.broadcastCharacter(c.id);
}

/** Bild des Abenteuers oder null (gelöschte/fremde Bilder fallen still weg). */
export function validImageOf(db: Db, advId: string, assetId: string | null): string | null {
  if (!assetId) return null;
  const a = getAssetRow(db, assetId);
  return a && a.adventureId === advId && a.kind === 'image' ? assetId : null;
}

export interface SpawnRequest {
  entryId: string;
  sceneId: string;
  x: number;
  y: number;
  hidden: boolean;
  assetId: string | null;
  lang?: 'de' | 'en';
  /** Besitzer (Beschwörung eines Spielers); fehlt = SL. */
  ownerPlayerId?: string | null;
  /** Farbe der Figur; fehlt = Monsterrot. */
  color?: string;
  /** Fertiger Eintrag in der Sprache des Bogens statt `entryId` (Wesen aus spirits.ts). */
  entry?: CompendiumEntry;
  /** Haltung (Ringfarbe); fehlt = keine. */
  stance?: Stance;
  /** TP aus den Trefferwürfeln statt Durchschnitt. */
  rollHp?: boolean | undefined;
}

/** Bogen eines Monster-Eintrags (nicht gefunden/kein Monster → Fehler), noch ohne Figur. */
export function createMonsterSheet(
  ctx: CompendiumCtx,
  req: Pick<SpawnRequest, 'entryId' | 'entry' | 'lang' | 'ownerPlayerId' | 'rollHp'> & {
    companionOf?: string;
  },
): { characterId: string; name: string; size: number; entry: CompendiumEntry } {
  const { db, advId } = ctx;
  const lang = req.lang ?? 'de';
  const entry = req.entry ?? localizeEntry(findEntry(db, advId, req.entryId) ?? notFound(), lang);
  const sheet = spawnSheet(entry, lang, spellCatalog(db, advId));
  if (entry.kind !== 'monster' || !sheet) throw new ActionError('notAMonster');
  if (JSON.stringify(sheet.items).length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
  const shownName = lang === 'en' && entry.nameEn ? entry.nameEn : entry.name;
  const name = numberedName(db, advId, shownName).slice(0, 120);
  const charId = newId();
  const { values, items, quickRolls } = sheet;
  // Der Vermerk behält den Durchschnitt: Gewürfelte TP gelten beim Auffrischen als eigene.
  const origin: SheetOrigin = { entryId: entry.id, lang, base: { values, items, quickRolls } };
  const hp = req.rollHp ? rolledHp(entry.monster?.hitDice, serverRng) : null;
  db.prepare(
    'INSERT INTO characters (id, adventure_id, name, template_id, owner_player_id, data, items, quick_rolls, companion_of, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    charId,
    advId,
    name,
    sheet.template,
    req.ownerPlayerId ?? null,
    JSON.stringify(hp === null ? values : { ...values, hp, hpMax: hp }),
    JSON.stringify(sheet.items),
    JSON.stringify(sheet.quickRolls),
    req.companionOf ?? null,
    JSON.stringify(origin),
  );
  ctx.broadcastCharacter(charId);
  return { characterId: charId, name, size: sheet.size, entry };
}

/** Kompendium-Eintrag als Monster: Bogen + verknüpfte Figur (nicht gefunden/kein Monster → Fehler). */
export function spawnMonster(
  ctx: CompendiumCtx,
  req: SpawnRequest,
): { tokenId: string; characterId: string; name: string } {
  const { db, advId } = ctx;
  const scene =
    getOne(db, 'scenes', toScene, req.sceneId, advId) ??
    (() => {
      throw new ActionError('notFound', { what: 'scene' });
    })();
  const { characterId: charId, name, size, entry } = createMonsterSheet(ctx, req);
  const assetId = validImageOf(db, advId, req.assetId) ?? validImageOf(db, advId, entry.assetId);
  const x = Math.min(Math.max(req.x, 0), scene.mapWidth);
  const y = Math.min(Math.max(req.y, 0), scene.mapHeight);
  const tokenId = newId();
  db.prepare(
    'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id, character_id, stance, knowledge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    tokenId,
    advId,
    scene.id,
    name,
    assetId,
    req.color ?? MONSTER_COLOR,
    x,
    y,
    size,
    req.hidden ? 1 : 0,
    req.ownerPlayerId ?? null,
    charId,
    req.stance ?? 'none',
    newTokenKnowledge(db, advId, req),
  );
  ctx.syncTokens(charId, tokenId);
  return { tokenId, characterId: charId, name };
}

/** Größe (Felder) der Figur eines Monster-Eintrags; null = kein Monster. */
export function monsterEntrySize(entry: CompendiumEntry): number | null {
  if (entry.kind !== 'monster') return null;
  return entry.monster ? monsterSize(entry.monster.type) : (entry.creature?.size ?? null);
}

export function handleCompendium(ctx: CompendiumCtx, msg: CompendiumMessage): void {
  const { db, rooms, advId } = ctx;
  const validImage = (assetId: string | null) => validImageOf(db, advId, assetId);
  const own = (id: string) => getOne(db, 'compendium', toCompendium, id, advId) ?? notFound();

  switch (msg.type) {
    case 'compendium.give':
      giveEntry(ctx, msg);
      return;
    case 'compendium.spells':
      readSpells(ctx, msg.characterId, msg.lang ?? 'de');
      return;
    case 'compendium.create': {
      const raw = cleanData(msg.entry);
      checkNameFree(db, advId, raw);
      const data = { ...raw, assetId: validImage(raw.assetId) };
      const n = db
        .prepare('SELECT COUNT(*) AS n FROM compendium WHERE adventure_id = ?')
        .get(advId) as { n: number };
      if (Number(n.n) >= COMPENDIUM_MAX) throw new ActionError('compendiumFull');
      const id = newId();
      db.prepare(
        'INSERT INTO compendium (id, adventure_id, kind, data, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run(id, advId, data.kind, JSON.stringify(data), Date.now());
      rooms.broadcastEntity(advId, 'compendium', own(id));
      return;
    }
    case 'compendium.update': {
      const before = own(msg.id);
      if (before.kind === 'monster') noteOrigins(db, advId, [msg.id]);
      const raw = cleanData(msg.entry);
      checkNameFree(db, advId, raw, msg.id);
      const data = { ...raw, assetId: validImage(raw.assetId) };
      const book = bookOf(db, advId);
      db.prepare('UPDATE compendium SET kind = ?, data = ?, updated_at = ? WHERE id = ?').run(
        data.kind,
        JSON.stringify(data),
        Date.now(),
        msg.id,
      );
      // Wird aus einem Gegenstand ein Monster, muss er bei Spielern verschwinden.
      if (before.kind !== data.kind && data.kind === 'monster')
        rooms.broadcastRemove(advId, 'compendium', msg.id);
      rooms.broadcastEntity(advId, 'compendium', own(msg.id));
      const renamed = followBuildName(db, advId, book, before, data);
      for (const id of renamed.entries) rooms.broadcastEntity(advId, 'compendium', own(id));
      renamed.sheets.forEach(ctx.broadcastCharacter);
      return;
    }
    case 'compendium.delete':
      own(msg.id);
      db.prepare('DELETE FROM compendium WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'compendium', msg.id);
      return;
    case 'compendium.spawn':
      spawnMonster(ctx, msg);
      return;
  }
}
