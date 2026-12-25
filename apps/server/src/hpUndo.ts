import {
  DEATH_FAIL_KEY,
  DEATH_SAVES_NEEDED,
  DEATH_SUCCESS_KEY,
  EMPTY_COMBAT,
  EXHAUSTION_DEAD,
  EXHAUSTION_MAX,
  HUNGER_KEY,
  MAJOR_WOUND,
  MEAL_DAY_KEY,
  effectiveHpMax,
  type Combat,
  type HpLog,
  type HpLogTarget,
  type Message,
  type Token,
  type Edition,
} from '@vtt/shared';
import { isDeepStrictEqual } from 'node:util';
import { ActionError } from './actions';
import { saveCombat } from './combat';
import { endConcentration } from './concentration';
import { setSheetCondition, type ConditionCtx } from './conditions';
import { tx, type Db } from './db';
import { sdAfterUndo } from './sdDying';
import { mbAfterUndo } from './mbBroken';
import { woundAfterUndo } from './wounds';
import { isAlly, reopenHeal } from './heal';
import { mbNoteApplied } from './mbDamage';
import { deathAfterHp, exhaustionDead, reviveAfterUndo, tracksDeathSaves } from './deathsave';
import { linkedTokens, sheetNumber } from './hplink';
import { chainPatch, diffJson, revertJson, type Patch } from './jsonPatch';
import { getOne, parseJson, toCharacter, toMessage, toScene, toToken, editionOf } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { owns } from './standIn';
import { noteElsewhere } from './sheetRecord';

/**
 * Schaden und Heilung zurücknehmen: `token.hpDelta` merkt sich zu seinem Protokolleintrag, was
 * sich geändert hat (TP, Zustände, Todesrettung, Konzentration samt Wirkungen, Gestalt,
 * verschwundene Beschwörungen). Zurückgenommen wird nur diese Änderung; späterer Schaden bleibt.
 * Gespeichert in `messages.hp_undo` (verlässt den Server nie, höchstens die letzten Einträge).
 */

export type Row = Record<string, unknown>;
type Table = 'tokens' | 'characters' | 'scenes';
type Rows = Record<Table, Map<string, Row>>;

interface Snapshot {
  at: number;
  rows: Rows;
  concentration: Row;
  combat: Combat;
}

export type ColumnPatch = { json: boolean; patch: Patch };
interface RowPatch {
  /** Geänderte Spalten … */
  cols?: Record<string, ColumnPatch>;
  /** … oder die gelöschte Zeile. */
  gone?: Row;
}

/** Was eine Aktion geändert hat (vorher/nachher), zum Zurücknehmen. */
export interface HpUndo {
  /** Beginn der Änderung (Uhrzeit des Servers); fehlt bei älteren Einträgen. */
  at?: number;
  tables: Record<Table, Record<string, RowPatch>>;
  concentration: Patch | null;
  combat: Patch | null;
  /** Kampf lief schon: nur dann gehört sein Stand zurück. */
  inCombat: boolean;
  /** Gestalt je Bogen nach der Änderung: hat sie seither gewechselt, passen die TP nicht mehr. */
  forms: Record<string, string | null>;
}

/** So viele Einträge je Abenteuer lassen sich zurücknehmen. */
export const HP_UNDO_KEEP = 100;

const TABLES: readonly Table[] = ['tokens', 'characters', 'scenes'];
/** Von Szenen zählt nur, was an einer Konzentration hängt. */
const COLUMNS: Record<Table, string> = {
  tokens: '*',
  characters: '*',
  scenes: 'id, areas, dark_zones',
};

export function hpSnapshot(db: Db, advId: string): Snapshot {
  const rowsOf = (table: Table) =>
    new Map(
      (
        db
          .prepare(`SELECT ${COLUMNS[table]} FROM ${table} WHERE adventure_id = ?`)
          .all(advId) as Row[]
      ).map((r) => [String(r['id']), { ...r }]),
    );
  const adv = db.prepare('SELECT concentration, combat FROM adventures WHERE id = ?').get(advId) as
    { concentration: string; combat: string } | undefined;
  return {
    at: Date.now(),
    rows: { tokens: rowsOf('tokens'), characters: rowsOf('characters'), scenes: rowsOf('scenes') },
    concentration: parseJson<Row>(adv?.concentration, {}),
    combat: { ...EMPTY_COMBAT, ...parseJson<Partial<Combat>>(adv?.combat, {}) },
  };
}

/** Spaltenwert als JSON-Liste oder -Objekt, sonst undefined. */
function structured(v: unknown): unknown {
  if (typeof v !== 'string' || !/^[[{]/.test(v)) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    // Kein JSON (z. B. ein Name mit Klammer): als Text vergleichen.
    return undefined;
  }
}

export function diffRow(before: Row, after: Row): RowPatch | null {
  const cols = Object.keys(before).flatMap((c): [string, ColumnPatch][] => {
    if (before[c] === after[c]) return [];
    const [b, a] = [structured(before[c]), structured(after[c])];
    const json = b !== undefined && a !== undefined;
    const patch = json ? diffJson(b, a) : diffJson(before[c], after[c]);
    return patch ? [[c, { json, patch }]] : [];
  });
  return cols.length ? { cols: Object.fromEntries(cols) } : null;
}

export const formOf = (r: Row | undefined): string | null =>
  parseJson<{ entryId?: string } | null>(r?.['form'], null)?.entryId ?? null;

function diffTable(before: Map<string, Row>, after: Map<string, Row>): Record<string, RowPatch> {
  return Object.fromEntries(
    [...before].flatMap(([id, b]): [string, RowPatch][] => {
      const a = after.get(id);
      const p = a ? diffRow(b, a) : { gone: b };
      return p ? [[id, p]] : [];
    }),
  );
}

/** Alles, was sich seit `before` geändert hat. */
export function changesSince(db: Db, advId: string, before: Snapshot): HpUndo {
  const after = hpSnapshot(db, advId);
  const table = (t: Table) => diffTable(before.rows[t], after.rows[t]);
  const characters = table('characters');
  const changes: HpUndo = {
    at: before.at,
    tables: { tokens: table('tokens'), characters, scenes: table('scenes') },
    concentration: diffJson(before.concentration, after.concentration),
    combat: diffJson(before.combat, after.combat),
    inCombat: before.combat.active,
    forms: Object.fromEntries(
      Object.keys(characters).map((id) => [id, formOf(after.rows.characters.get(id))]),
    ),
  };
  if (hasChanges(changes)) noteElsewhere(advId);
  return changes;
}

/** Hat die Aktion überhaupt etwas geändert? */
export const hasChanges = (c: HpUndo): boolean =>
  !!c.concentration || !!c.combat || TABLES.some((t) => Object.keys(c.tables[t]).length > 0);

/** Änderung seit `before` am Protokolleintrag merken; ältere Einträge verfallen. */
export function rememberHpUndo(db: Db, advId: string, messageId: string, before: Snapshot): void {
  saveHpUndo(db, advId, messageId, changesSince(db, advId, before));
}

export function saveHpUndo(db: Db, advId: string, messageId: string, undo: HpUndo): void {
  db.prepare('UPDATE messages SET hp_undo = ? WHERE id = ?').run(JSON.stringify(undo), messageId);
  db.prepare(
    `UPDATE messages SET hp_undo = NULL WHERE adventure_id = ? AND hp_undo IS NOT NULL AND rowid NOT IN (
       SELECT rowid FROM messages WHERE adventure_id = ? AND hp_undo IS NOT NULL
       ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
  ).run(advId, advId, HP_UNDO_KEEP);
}

/** Zwei Änderungen derselben Felder ohne weitere Folgen als eine; null = nicht zusammenfassbar. */
export function chainUndo(first: HpUndo, then: HpUndo): HpUndo | null {
  const plain = (u: HpUndo) =>
    !u.concentration && !u.combat && Object.keys(u.tables.scenes).length === 0;
  if (!plain(first) || !plain(then) || !isDeepStrictEqual(first.forms, then.forms)) return null;
  // Zeilen und Spalten als verschachtelte Änderung: gleiche Regeln wie für die Felder darin.
  const nested = (rows: Record<string, RowPatch>): Patch | null => {
    const list = Object.entries(rows).map(([id, { cols }]): [string, Patch] | null =>
      cols
        ? [
            id,
            {
              t: 'object',
              keys: Object.fromEntries(Object.entries(cols).map(([c, x]) => [c, x.patch])),
            },
          ]
        : null,
    );
    const known = list.filter((x) => x !== null);
    return known.length === list.length ? { t: 'object', keys: Object.fromEntries(known) } : null;
  };
  const chain = (table: Table): Record<string, RowPatch> | null => {
    const [a, b] = [nested(first.tables[table]), nested(then.tables[table])];
    const both = a && b && chainPatch(a, b);
    if (both?.t !== 'object') return null;
    return Object.fromEntries(
      Object.entries(both.keys).map(([id, row]): [string, RowPatch] => {
        const { cols = {} } = first.tables[table][id]!;
        const patches = row.t === 'object' ? row.keys : {};
        return [
          id,
          {
            cols: Object.fromEntries(
              Object.entries(cols).map(([c, x]) => [c, { ...x, patch: patches[c]! }]),
            ),
          },
        ];
      }),
    );
  };
  const [tokens, characters] = [chain('tokens'), chain('characters')];
  return tokens && characters ? { ...then, tables: { tokens, characters, scenes: {} } } : null;
}

const num = (v: unknown): number => sheetNumber(v) ?? 0;

/** TP zurückrechnen: unverändert = exakt wie vorher, sonst nur um den Betrag dieser Änderung. */
function revertHp(p: Patch, now: unknown, max: number | null): unknown {
  if (p.t !== 'value' || sheetNumber(p.a) === null || sheetNumber(p.b) === null)
    return revertJson(p, now);
  if (sheetNumber(now) === null || num(now) === num(p.a)) return revertJson(p, now);
  const cur = num(now);
  const next = cur + num(p.b) - num(p.a);
  // Nie über das Maximum heilen und nie unter 0 ziehen (außer, es war schon so).
  return next > cur ? Math.min(next, Math.max(cur, max ?? next)) : Math.max(next, Math.min(cur, 0));
}

/** Temporäre TP addieren sich nicht: neuere bleiben, wenn sie höher sind. */
function revertTemp(p: Patch, now: unknown, none: unknown): unknown {
  if (p.t !== 'value' || num(now) === num(p.a)) return p.t === 'value' ? p.b : now;
  const next = num(p.b) > num(p.a) ? Math.max(num(now), num(p.b)) : num(now) + num(p.b) - num(p.a);
  return next > 0 ? next : none;
}

/** Zähler der Todesrettung: nur die eigenen Kreuze zurück, spätere bleiben. */
function revertCount(p: Patch, now: unknown): unknown {
  if (p.t !== 'value' || num(now) === num(p.a)) return p.t === 'value' ? p.b : now;
  return Math.max(0, Math.min(DEATH_SAVES_NEEDED, num(now) + num(p.b) - num(p.a)));
}

/** Erschöpfung: nur die eigenen Stufen zurück, spätere bleiben. */
function revertExhaustion(p: Patch, now: unknown): unknown {
  if (p.t !== 'value' || num(now) === num(p.a)) return p.t === 'value' ? p.b : now;
  return Math.max(0, Math.min(EXHAUSTION_MAX, num(now) + num(p.b) - num(p.a)));
}

function revertValues(edition: Edition, p: Patch, now: unknown): unknown {
  if (p.t !== 'object') return revertJson(p, now);
  const {
    hp,
    hpTemp,
    exhaustion,
    [DEATH_FAIL_KEY]: fail,
    [DEATH_SUCCESS_KEY]: success,
    ...rest
  } = p.keys;
  const plain = revertJson({ t: 'object', keys: rest }, now) as Row;
  // Vor den TP: Ab Stufe 4 ist ihr Maximum halbiert.
  const values = exhaustion
    ? { ...plain, exhaustion: revertExhaustion(exhaustion, plain['exhaustion']) }
    : plain;
  const max = effectiveHpMax(edition, values as Parameters<typeof effectiveHpMax>[1]);
  // Felder, die es vorher nicht gab, verschwinden wieder (JSON lässt undefined weg).
  return {
    ...values,
    ...(hp ? { hp: revertHp(hp, values['hp'], max) } : {}),
    ...(fail ? { [DEATH_FAIL_KEY]: revertCount(fail, values[DEATH_FAIL_KEY]) } : {}),
    ...(success ? { [DEATH_SUCCESS_KEY]: revertCount(success, values[DEATH_SUCCESS_KEY]) } : {}),
    ...(hpTemp ? { hpTemp: revertTemp(hpTemp, values['hpTemp'], '') } : {}),
  };
}

export function revertRow(
  edition: Edition,
  table: Table,
  now: Row,
  cols: Record<string, ColumnPatch>,
): Row {
  // Höchst-TP zuerst: danach richten sich die TP.
  const maxCol = cols['hp_max'];
  const max = maxCol ? revertJson(maxCol.patch, now['hp_max']) : now['hp_max'];
  return Object.fromEntries(
    Object.entries(cols).map(([c, { json, patch }]) => {
      const cur = now[c];
      if (table === 'tokens' && c === 'hp') return [c, revertHp(patch, cur, max as number | null)];
      if (table === 'tokens' && c === 'hp_temp') return [c, revertTemp(patch, cur, null)];
      if (!json) return [c, revertJson(patch, cur)];
      const value = structured(cur);
      if (value === undefined) return [c, cur];
      const next =
        table === 'characters' && c === 'data'
          ? revertValues(edition, patch, value)
          : revertJson(patch, value);
      return [c, JSON.stringify(next)];
    }),
  );
}

type Sql = string | number | null;

function writeCols(db: Db, table: Table, id: string, cols: Row): void {
  const names = Object.keys(cols);
  if (!names.length) return;
  db.prepare(`UPDATE ${table} SET ${names.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`).run(
    ...names.map((c) => (cols[c] ?? null) as Sql),
    id,
  );
}

/** Verschwundene Beschwörung wieder einsetzen; inzwischen gelöschte Bilder und Szenen fehlen. */
function insertRow(db: Db, table: Table, row: Row): boolean {
  const has = (t: string, id: unknown) =>
    !!db.prepare(`SELECT 1 FROM ${t} WHERE id = ?`).get(String(id));
  if (table === 'tokens' && !has('scenes', row['scene_id'])) return false;
  const image = table === 'tokens' ? 'asset_id' : 'portrait';
  const full = row[image] && !has('assets', row[image]) ? { ...row, [image]: null } : row;
  const names = Object.keys(full);
  db.prepare(
    `INSERT INTO ${table} (${names.map((c) => `"${c}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
  ).run(...names.map((c) => full[c] as Sql));
  return true;
}

/** Wirker, deren Konzentration bei dieser Änderung endete. */
const endedKeys = (p: Patch | null): string[] =>
  p?.t === 'object'
    ? Object.entries(p.keys).flatMap(([k, x]) =>
        x.t === 'value' && x.b !== undefined && x.a === undefined ? [k] : [],
      )
    : [];

/** Seither neu konzentriert: der alte Zauber kommt nicht zurück, nur Figur und Bogen der Ziele. */
function withoutSpell(undo: HpUndo, targets: ReadonlySet<string>): HpUndo {
  const only = (rows: Record<string, RowPatch>) =>
    Object.fromEntries(
      Object.entries(rows).flatMap(([id, p]): [string, RowPatch][] => {
        if (!targets.has(id)) return [];
        if (!p.cols) return [[id, p]];
        const { buffs: _buffs, areas: _areas, ...cols } = p.cols;
        return [[id, { cols }]];
      }),
    );
  const { tokens, characters } = undo.tables;
  return {
    ...undo,
    tables: { tokens: only(tokens), characters: only(characters), scenes: {} },
    concentration: null,
    combat: null,
  };
}

/** Getroffene Figuren samt Bögen und deren übrigen Figuren. */
function targetIds(ctx: ConditionCtx, undo: HpUndo, tokenIds: readonly string[]): Set<string> {
  return new Set(
    tokenIds.flatMap((tokenId) => {
      const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
      const gone = undo.tables.tokens[tokenId]?.gone?.['character_id'];
      const sheet = t?.characterId ?? (gone ? String(gone) : null);
      const linked = sheet ? linkedTokens(ctx.db, ctx.advId, sheet).map((x) => x.id) : [];
      return [tokenId, ...(sheet ? [sheet] : []), ...linked];
    }),
  );
}

interface Written {
  changed: Record<Table, string[]>;
  /** TP je Bogen vor dem Zurücknehmen. */
  hpBefore: Map<string, number | null>;
}

function writeAll(ctx: ConditionCtx, undo: HpUndo, now: Snapshot): Written {
  const { db } = ctx;
  const edition = editionOf(ctx);
  const changed: Written['changed'] = { tokens: [], characters: [], scenes: [] };
  const hpBefore = new Map<string, number | null>();
  // Bögen vor Figuren: Figuren verweisen auf sie.
  for (const table of ['characters', 'tokens', 'scenes'] as const)
    for (const [id, p] of Object.entries(undo.tables[table])) {
      const row = now.rows[table].get(id);
      if (p.gone ? row || !insertRow(db, table, p.gone) : !row) continue;
      if (row && p.cols) {
        if (table === 'characters') {
          const values = parseJson<Row>(row['data'], {});
          hpBefore.set(id, sheetNumber(values['hp']));
        }
        writeCols(db, table, id, revertRow(edition, table, row, p.cols));
      }
      changed[table].push(id);
    }
  if (undo.concentration)
    db.prepare('UPDATE adventures SET concentration = ? WHERE id = ?').run(
      JSON.stringify(revertJson(undo.concentration, now.concentration)),
      ctx.advId,
    );
  return { changed, hpBefore };
}

/** Geändertes verteilen; Figuren „still“: Zurücknehmen ist weder Treffer noch Heilung. */
function broadcastAll(ctx: ConditionCtx, { changed }: Written): void {
  const { db, rooms, advId } = ctx;
  for (const id of changed.characters) {
    const c = getOne(db, 'characters', toCharacter, id, advId);
    if (c) rooms.broadcastEntity(advId, 'character', c);
  }
  for (const id of changed.tokens) {
    const t = getOne(db, 'tokens', toToken, id, advId);
    if (t) rooms.broadcastEntity(advId, 'token', t, true);
  }
  for (const id of changed.scenes) {
    const s = getOne(db, 'scenes', toScene, id, advId);
    if (s) rooms.broadcastEntity(advId, 'scene', s);
  }
}

/** Todesrettung nachziehen, wenn seither weitere Änderungen (Treffer, Todeswürfe) kamen. */
function settleDeath(
  ctx: ConditionCtx,
  undo: HpUndo,
  hpBefore: ReadonlyMap<string, number | null>,
  at: number | undefined,
): void {
  for (const [id, before] of hpBefore) {
    const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
    if (!c || before === null) continue;
    const after = num(c.values['hp']);
    const data = undo.tables.characters[id]?.cols?.['data']?.patch;
    const hp = data?.t === 'object' ? data.keys['hp'] : undefined;
    const exact = hp?.t === 'value' && num(hp.b) === after;
    sdAfterUndo(ctx, c, before, exact);
    mbAfterUndo(ctx, c, before);
    woundAfterUndo(ctx, c, data?.t === 'object' && !!data.keys[MAJOR_WOUND], at);
    if (!tracksDeathSaves(c)) continue;
    if (before <= 0 && after > 0) {
      reviveAfterUndo(ctx, c);
      continue;
    }
    if (after > 0) continue;
    // Weniger als drei Misserfolge übrig: der tödliche Treffer war dieser.
    if (before <= 0 && num(c.values[DEATH_FAIL_KEY]) < DEATH_SAVES_NEEDED) {
      if (c.conditions.includes('dead') && !exhaustionDead(c))
        setSheetCondition(ctx, id, 'dead', false);
      continue;
    }
    // Genau der alte Stand (Heilung zurück): Zähler und Zustände sind schon wie vorher.
    if (before > 0 && !exact) deathAfterHp(ctx, id, before, 0);
  }
}

/** Zurückgeholte Konzentration hält nur, wer noch steht. */
function dropLostConcentration(ctx: ConditionCtx, keys: readonly string[]): void {
  for (const key of keys) {
    const c = getOne(ctx.db, 'characters', toCharacter, key, ctx.advId);
    const hp = c
      ? sheetNumber(c.values['hp'])
      : (getOne(ctx.db, 'tokens', toToken, key, ctx.advId)?.hp ?? null);
    if (hp !== null && hp <= 0) endConcentration(ctx, key, 'released');
  }
}

/** Spieler: nur eigene Einträge über Figuren, die ihnen noch gehören. */
function mayUndo(ctx: ConditionCtx, viewer: Viewer, m: Message, log: HpLog): boolean {
  if (viewer.role === 'gm') return true;
  if (m.authorId !== viewer.playerId) return false;
  return log.targets.every(({ tokenId }) => {
    const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
    if (owns(viewer, t?.ownerPlayerId)) return true;
    // Heilung aus dem eigenen Wurf: auch an Verbündeten.
    if (t && log.source && isAlly(ctx, t)) return true;
    // Bogen ohne Figur steht mit seiner eigenen ID im Protokoll.
    const sheet = t ? t.characterId : tokenId;
    const c = sheet ? getOne(ctx.db, 'characters', toCharacter, sheet, ctx.advId) : null;
    if (!t && !c) return true;
    return !!c && owns(viewer, c.ownerPlayerId);
  });
}

export type RevertCtx = ConditionCtx & { rooms: Rooms; sync: (charId: string) => void };

/** Protokollierten Schaden bzw. Heilung zurücknehmen. */
export function undoHp(ctx: RevertCtx & { viewer: Viewer }, messageId: string): void {
  const { db, advId } = ctx;
  const row = db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, advId) as Row | undefined;
  const msg = row ? toMessage(row) : null;
  // Fremde Einträge melden sich wie unbekannte.
  if (!msg?.hp || !mayUndo(ctx, ctx.viewer, msg, msg.hp))
    throw new ActionError('notFound', { what: 'message' });
  const stored = parseJson<HpUndo | null>(row!['hp_undo'], null);
  if (!stored) throw new ActionError('nothingToUndo');
  const { undo: _open, ...log } = msg.hp;
  const done: HpLog = { ...log, undone: true };
  revertChanges(
    ctx,
    stored,
    log.targets.map((x) => x.tokenId),
    {
      save: () =>
        db
          .prepare('UPDATE messages SET hp = ?, hp_undo = NULL WHERE id = ?')
          .run(JSON.stringify(done), msg.id),
      announce: () => ctx.rooms.broadcastMessage(advId, { ...msg, hp: done }),
    },
  );
  mbNoteApplied(ctx, log.source);
  reopenHeal(
    ctx,
    log.source,
    log.targets.map((x) => x.tokenId),
  );
}

/** Was sich vom Gemerkten noch zurücknehmen lässt; `stale` = Gestalt gewechselt oder Figur weg. */
function planRevert(
  ctx: ConditionCtx,
  stored: HpUndo,
  tokenIds: readonly string[],
  now: Snapshot,
): { undo: HpUndo; ended: string[]; replaced: boolean; stale: boolean } {
  const ended = endedKeys(stored.concentration);
  const replaced = ended.some((k) => Object.hasOwn(now.concentration, k));
  const targets = targetIds(ctx, stored, tokenIds);
  const undo = replaced ? withoutSpell(stored, targets) : stored;
  const moved = Object.entries(stored.forms).some(
    ([id, form]) => now.rows.characters.has(id) && formOf(now.rows.characters.get(id)) !== form,
  );
  // Verwandlung käme zurück, ihr Wirker hält inzwischen aber einen anderen Zauber.
  const edition = editionOf(ctx);
  const unheld =
    replaced &&
    Object.entries(undo.tables.characters).some(([id, p]) => {
      const row = now.rows.characters.get(id);
      if (!row || !p.cols?.['form']) return false;
      const old = revertRow(edition, 'characters', row, { form: p.cols['form'] });
      const caster = parseJson<{ caster?: string } | null>(old['form'], null)?.caster;
      return caster !== undefined && ended.includes(caster);
    });
  // Nur Kampfstand oder Konzentration geändert: hängt an keiner Zeile.
  const bare = TABLES.every((t) => Object.keys(stored.tables[t]).length === 0);
  const left = TABLES.some((t) =>
    Object.entries(undo.tables[t]).some(([id, p]) => p.gone || now.rows[t].has(id)),
  );
  return { undo, ended, replaced, stale: moved || unheld || (!bare && !left) };
}

/** Vorab prüfen, ob `revertChanges` durchgeht. */
export const canRevert = (
  ctx: ConditionCtx,
  stored: HpUndo,
  tokenIds: readonly string[],
): boolean => !planRevert(ctx, stored, tokenIds, hpSnapshot(ctx.db, ctx.advId)).stale;

/**
 * Gemerkte Änderung zurücknehmen, spätere bleiben. `entry`: zugehörigen Protokolleintrag in
 * derselben Transaktion speichern und danach verteilen.
 */
export function revertChanges(
  ctx: RevertCtx,
  stored: HpUndo,
  tokenIds: readonly string[],
  entry?: { save: () => unknown; announce: () => void },
): void {
  const { db, advId } = ctx;
  const now = hpSnapshot(db, advId);
  const { undo, ended, replaced, stale } = planRevert(ctx, stored, tokenIds, now);
  if (stale) throw new ActionError('hpUndoStale');

  const written = tx(db, () => {
    const w = writeAll(ctx, undo, now);
    entry?.save();
    return w;
  });
  entry?.announce();
  broadcastAll(ctx, written);
  if (undo.combat && now.combat.active === undo.inCombat)
    saveCombat(db, ctx.rooms, advId, revertJson(undo.combat, now.combat) as Combat);
  settleDeath(ctx, undo, written.hpBefore, stored.at);
  // Seither dazugekommene Figuren desselben Bogens ziehen mit.
  for (const id of written.changed.characters) ctx.sync(id);
  if (!replaced) dropLostConcentration(ctx, ended);
}

/** Von den Bogenwerten nur Mahlzeiten und Erschöpfung samt gekappter TP (nicht die einer Gestalt). */
function exhaustionOnly(col: ColumnPatch, reshaped: boolean): ColumnPatch | null {
  if (col.patch.t !== 'object') return null;
  const { exhaustion, hp, [HUNGER_KEY]: hunger, [MEAL_DAY_KEY]: mealDay } = col.patch.keys;
  if (!exhaustion && !mealDay) return null;
  const keys = {
    ...(exhaustion ? { exhaustion } : {}),
    ...(hunger ? { [HUNGER_KEY]: hunger } : {}),
    ...(mealDay ? { [MEAL_DAY_KEY]: mealDay } : {}),
    ...(hp && !reshaped ? { hp } : {}),
  };
  return { ...col, patch: { t: 'object', keys } };
}

/** Nur Lichter, Gegenstände und Erschöpfung: hängt an keinem Zauber und keiner Gestalt. */
function lightsAndItems({ tables }: HpUndo): HpUndo {
  const only = (rows: Record<string, RowPatch>, names: readonly string[]) =>
    Object.fromEntries(
      Object.entries(rows).flatMap(([id, { cols = {} }]): [string, RowPatch][] => {
        const kept = Object.entries(cols).flatMap(([c, p]): [string, ColumnPatch][] => {
          const part = c === 'data' ? exhaustionOnly(p, 'form' in cols) : p;
          return names.includes(c) && part ? [[c, part]] : [];
        });
        return kept.length ? [[id, { cols: Object.fromEntries(kept) }]] : [];
      }),
    );
  return {
    tables: {
      tokens: only(tables.tokens, ['burn', 'light']),
      characters: only(tables.characters, ['items', 'data']),
      scenes: {},
    },
    concentration: null,
    combat: null,
    inCombat: false,
    forms: {},
  };
}

/**
 * Folgen vergangener Spielzeit zurücknehmen. Wurde seither neu gezaubert oder die Gestalt
 * gewechselt, bleiben Zauber und Gestalten, wie sie jetzt sind.
 */
export function revertElapsed(ctx: RevertCtx, stored: HpUndo): void {
  const ids = Object.keys(stored.tables.tokens);
  const { stale, replaced } = planRevert(ctx, stored, ids, hpSnapshot(ctx.db, ctx.advId));
  const changes = stale || replaced ? lightsAndItems(stored) : stored;
  if (!hasChanges(changes) || !canRevert(ctx, changes, ids)) return;
  revertChanges(ctx, changes, ids);
  for (const [id, { cols }] of Object.entries(changes.tables.characters)) {
    const data = cols?.['data']?.patch;
    const tired = data?.t === 'object' ? data.keys['exhaustion'] : undefined;
    // An dieser Erschöpfung gestorben: lebt wieder.
    if (tired?.t !== 'value' || num(tired.a) < EXHAUSTION_DEAD) continue;
    const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
    if (c?.conditions.includes('dead') && !exhaustionDead(c))
      setSheetCondition(ctx, id, 'dead', false);
  }
}

/** Ziel im Protokoll: Wer die TP der Figur sieht, liest auch die Änderung. */
export function hpLogTarget(ctx: ConditionCtx, t: Token, delta: number): HpLogTarget {
  const sheet =
    t.characterId && getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  const owner = t.ownerPlayerId ?? (sheet ? sheet.ownerPlayerId : null);
  const secret = t.hidden || ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id });
  return {
    tokenId: t.id,
    name: t.name,
    delta,
    ...(owner && !t.hidden ? { owner } : {}),
    ...(t.hpVisible && !secret ? { open: true } : {}),
  };
}
