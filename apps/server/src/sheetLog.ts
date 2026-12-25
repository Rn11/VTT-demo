import {
  SHEET_ITEMS_MAX,
  SHEET_LOG_KEEP,
  acAfterUpdate,
  luckOf,
  fieldNumber,
  type Character,
  type ClientMessage,
  type Condition,
  type SheetCause,
  type SheetChange,
  type SheetLogEntry,
} from '@vtt/shared';
import { ActionError, SHEET_MAX_CHARS, type NewMessage } from './actions';
import { newId, tx, type Db } from './db';
import {
  chainUndo,
  diffRow,
  formOf,
  revertChanges,
  revertRow,
  type ColumnPatch,
  type HpUndo,
  type RevertCtx,
  type Row,
} from './hpUndo';
import { editionOf, getOne, parseJson, toCharacter } from './repo';
import type { Conn, Rooms } from './rooms';
import {
  chainFields,
  coverChanges,
  newlyMasked,
  sheetChanges,
  type Masked,
  type SheetState,
} from './sheetDiff';
import { itemsUndo, revertItems, type ItemsUndo } from './sheetItemsUndo';
import { endRecord, startRecord } from './sheetRecord';
import { actingIds, owns } from './standIn';
import type { Viewer } from './visibility';

/**
 * Verlauf der Spielerbögen (#249). Ein Auslöser der Datenbank (`watchSheets` in db.ts) hält den Stand
 * vor der ersten Änderung fest, egal welches Modul schreibt; nach der Aktion wird daraus ein Eintrag.
 *
 * Gespeichert sind zwei Fassungen: für die SL mit der Wahrheit hinter Unerkanntem, für Spieler nur
 * mit Decknamen. Zurücknehmen läuft wie im Protokoll (hpUndo.ts): nur dieser Schritt, Späteres bleibt.
 */

type MsgType = ClientMessage['type'];

const CAUSES: Partial<Record<MsgType, SheetCause>> = {
  'character.update': 'edit',
  'token.update': 'edit',
  'character.levelUp': 'levelUp',
  'character.rest': 'rest',
  'character.hitDie': 'rest',
  'party.rest': 'rest',
  'character.prepare': 'prepare',
  'character.land': 'prepare',
  'character.tome': 'prepare',
  'token.hpDelta': 'hp',
  'mob.apply': 'hp',
  'aid.treat': 'hp',
  'compendium.give': 'items',
  'reward.grant': 'items',
  'food.eat': 'items',
  'hp.undo': 'undo',
};

const CAUSE_GROUPS: Readonly<Record<string, SheetCause>> = {
  form: 'form',
  heal: 'hp',
  item: 'items',
  loot: 'items',
  shop: 'items',
  party: 'items',
  spell: 'use',
  scroll: 'use',
  caster: 'use',
  reaction: 'use',
  feature: 'use',
  torch: 'use',
  history: 'undo',
  sheet: 'undo',
};

export const causeOf = (type: MsgType): SheetCause =>
  CAUSES[type] ?? CAUSE_GROUPS[type.split('.')[0]!] ?? 'other';

/**
 * Was Spieler selbst zurücknehmen: hängt nur am eigenen Bogen. Rast, Trefferwürfel und Vorbereiten nicht,
 * sonst ließe sich so lange neu würfeln oder umstellen, bis es passt.
 */
const OWN_UNDO: ReadonlySet<string> = new Set<SheetCause>(['edit', 'levelUp', 'undo']);

/** Auf dem Server gewürfelte TP: Nur die SL gibt einen neuen Wurf. */
const isRolled = (msg: ClientMessage): boolean =>
  msg.type === 'character.levelUp' && msg.hp === 'roll';

interface Author {
  /** `gm`, Spieler-ID oder leer (der Tisch selbst). */
  id: string;
  name: string;
}

const TABLE: Author = { id: '', name: '' };
const authorOf = (v: Viewer): Author => ({
  id: v.role === 'gm' ? 'gm' : v.playerId,
  name: v.name,
});

/** Eine Minute lang wächst der letzte Eintrag mit (Knopf −/+, Tippen in Etappen). */
const MERGE_MS = 60_000;
/** Höchstens so viel Text hält ein Bogen zum Zurücknehmen vor. */
const UNDO_CHARS = 1_000_000;

function stateOf(row: Row): SheetState {
  const { name, templateId, values, custom, quickRolls, items, conditions } = toCharacter(row);
  const form = parseJson<{ name?: string } | null>(row['form'], null);
  return {
    ...{ name, templateId, values, custom, quickRolls, items, conditions },
    form: form ? (form.name ?? '?') : null,
  };
}

/** „Konzentriert“ hängt am laufenden Zauber: Der Verlauf nimmt ihn weder weg noch bringt er ihn zurück. */
function withoutConcentration(col: ColumnPatch): ColumnPatch | null {
  if (col.patch.t !== 'set') return col;
  const other = (x: unknown) => x !== ('concentrating' satisfies Condition);
  const patch = {
    ...col.patch,
    gone: col.patch.gone.filter(other),
    born: col.patch.born.filter(other),
  };
  return patch.gone.length + patch.born.length ? { ...col, patch } : null;
}

const sheetUndo = (
  id: string,
  at: number,
  cols: Record<string, ColumnPatch>,
  form: string | null,
) =>
  ({
    at,
    tables: { tokens: {}, characters: { [id]: { cols } }, scenes: {} },
    concentration: null,
    combat: null,
    inCombat: false,
    forms: { [id]: form },
  }) satisfies HpUndo;

/** Gegenstände eigens (sheetItemsUndo.ts), der Rest wie im Protokoll. */
interface SheetUndo {
  sheet: HpUndo;
  items: ItemsUndo | null;
}

function undoOf(before: Row, after: Row, at: number, items: ItemsUndo | null): SheetUndo | null {
  // Nur die Gegenstände anders? Die stehen schon in `items`.
  const changed = diffRow({ ...before, items: null }, { ...after, items: null })?.cols ?? {};
  const { conditions, form, ...cols } = changed;
  // Gestalten beendet nur „Gestalt beenden“: Daran hängen Figur, Werte und Dauer.
  if (form) return null;
  const kept = conditions && withoutConcentration(conditions);
  const all = { ...cols, ...(kept ? { conditions: kept } : {}) };
  if (!items && Object.keys(all).length === 0) return null;
  return { sheet: sheetUndo(String(before['id']), at, all, formOf(after)), items };
}

interface Draft {
  characterId: string;
  advId: string;
  at: number;
  cause: SheetCause;
  gm: SheetChange[];
  open: SheetChange[];
  undo: SheetUndo | null;
  elsewhere: boolean;
  gmOnly: boolean;
}

/** Letzten Eintrag erweitern statt einen neuen zu schreiben (gleiche Hand, gleiche Felder). */
function mergeInto(db: Db, d: Draft, author: Author): boolean {
  if (d.cause !== 'edit') return false;
  const last = db
    .prepare('SELECT * FROM sheet_log WHERE character_id = ? ORDER BY at DESC, rowid DESC LIMIT 1')
    .get(d.characterId) as Row | undefined;
  if (
    !last ||
    last['cause'] !== 'edit' ||
    last['author_id'] !== author.id ||
    last['undone'] ||
    Boolean(last['elsewhere']) !== d.elsewhere ||
    d.at - Number(last['at']) > MERGE_MS
  )
    return false;
  const gm = chainFields(parseJson<SheetChange[]>(last['changes'], []), d.gm);
  const open = chainFields(parseJson<SheetChange[]>(last['public_changes'], []), d.open);
  const old = parseJson<SheetUndo | null>(last['undo'], null);
  const fields = old && d.undo && !old.items && !d.undo.items;
  const sheet = fields ? chainUndo(old.sheet, d.undo!.sheet) : null;
  const undo: SheetUndo | null = sheet && { sheet, items: null };
  // Was woanders zurückgenommen wird, hat hier keinen Stand: Die Anzeige genügt.
  if (!gm || !open || (!undo && !d.elsewhere)) return false;
  const id = String(last['id']);
  if (gm.length === 0) db.prepare('DELETE FROM sheet_log WHERE id = ?').run(id);
  else
    db.prepare(
      'UPDATE sheet_log SET at = ?, changes = ?, public_changes = ?, undo = ? WHERE id = ?',
    ).run(d.at, JSON.stringify(gm), JSON.stringify(open), undo && JSON.stringify(undo), id);
  return true;
}

function trim(db: Db, characterId: string): void {
  db.prepare(
    `DELETE FROM sheet_log WHERE character_id = ? AND rowid NOT IN (
       SELECT rowid FROM sheet_log WHERE character_id = ? ORDER BY at DESC, rowid DESC LIMIT ?)`,
  ).run(characterId, characterId, SHEET_LOG_KEEP);
  db.prepare(
    `UPDATE sheet_log SET undo = NULL WHERE rowid IN (
       SELECT id FROM (SELECT rowid AS id, SUM(LENGTH(undo)) OVER (ORDER BY at DESC, rowid DESC) AS total
         FROM sheet_log WHERE character_id = ? AND undo IS NOT NULL) WHERE total > ?)`,
  ).run(characterId, UNDO_CHARS);
}

/** Gerade verdeckt: Ältere Einträge nennen den Gegenstand für Spieler nur noch mit Decknamen. */
function coverOlder(db: Db, characterId: string, masked: readonly Masked[]): void {
  if (masked.length === 0) return;
  const rows = db
    .prepare(
      'SELECT id, public_changes FROM sheet_log WHERE character_id = ? ORDER BY at DESC, rowid DESC',
    )
    .all(characterId) as { id: string; public_changes: string }[];
  const write = db.prepare('UPDATE sheet_log SET public_changes = ? WHERE id = ?');
  const texts = new Map(rows.map((r) => [r.id, r.public_changes]));
  for (const m of masked) {
    for (const { id } of rows) {
      const { changes, start } = coverChanges(parseJson<SheetChange[]>(texts.get(id), []), m);
      texts.set(id, JSON.stringify(changes));
      if (start) break;
    }
  }
  for (const r of rows) {
    const next = texts.get(r.id)!;
    if (next !== r.public_changes) write.run(next, r.id);
  }
}

function record(db: Db, d: Draft, author: Author): void {
  if (mergeInto(db, d, author)) return;
  db.prepare(
    `INSERT INTO sheet_log (id, adventure_id, character_id, at, author_id, author_name, cause, changes,
       public_changes, undo, elsewhere, gm_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    newId(),
    d.advId,
    d.characterId,
    d.at,
    author.id,
    author.name,
    d.cause,
    JSON.stringify(d.gm),
    JSON.stringify(d.open),
    d.undo && !d.elsewhere ? JSON.stringify(d.undo) : null,
    d.elsewhere ? 1 : 0,
    d.gmOnly ? 1 : 0,
  );
  trim(db, d.characterId);
}

/** Festgehaltene Stände abholen und als Einträge ablegen. */
function collect(
  db: Db,
  author: Author,
  step: Pick<Draft, 'cause' | 'elsewhere' | 'gmOnly'>,
): void {
  const stands = db.prepare('SELECT * FROM temp.sheet_before').all() as Row[];
  if (stands.length === 0) return;
  tx(db, () => {
    db.exec('DELETE FROM temp.sheet_before');
    for (const stand of stands) {
      const id = String(stand['id']);
      const after = db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as Row | undefined;
      if (!after) continue;
      const { at, ...columns } = stand;
      const before: Row = { ...after, ...columns };
      const [b, a] = [stateOf(before), stateOf(after)];
      coverOlder(db, id, newlyMasked(b.items, a.items));
      const { gm, open } = sheetChanges(b, a);
      if (gm.length === 0) continue;
      record(
        db,
        {
          characterId: id,
          advId: String(after['adventure_id']),
          at: Number(at),
          ...step,
          ...{ gm, open },
          undo: undoOf(before, after, Number(at), itemsUndo(b.items, a.items)),
        },
        author,
      );
    }
  });
}

/** Der Verlauf ist Beiwerk: Scheitert er, gilt die Aktion trotzdem. */
function collectSafely(...args: Parameters<typeof collect>): void {
  try {
    collect(...args);
  } catch (err) {
    console.error('Verlauf der Bögen nicht gespeichert:', err);
  }
}

/** Aktion ausführen und danach festhalten, was sie an Spielerbögen geändert hat. */
export function withSheetLog(db: Db, conn: Conn, msg: ClientMessage, run: () => void): void {
  const { type } = msg;
  const own = startRecord(conn.adventureId);
  if (!own) return run();
  // Was der Server zwischendurch von selbst geändert hat, gehört nicht zu dieser Aktion.
  collectSafely(db, TABLE, { cause: 'auto', elsewhere: false, gmOnly: false });
  try {
    run();
  } finally {
    endRecord(conn.adventureId);
    // Protokoll und Kartenverlauf haben ihr eigenes Zurück: Umkehren zählte doppelt.
    const reverted = type === 'hp.undo' || type === 'history.undo' || type === 'history.redo';
    collectSafely(db, authorOf(conn.viewer), {
      cause: causeOf(type),
      elsewhere: own.elsewhere || reverted,
      gmOnly: isRolled(msg),
    });
  }
}

const maySee = (v: Viewer, c: Character): boolean =>
  v.role === 'gm' || (!v.spectator && owns(v, c.ownerPlayerId));

/** Spieler: nur, was sie selbst (oder wen sie vertreten) getan haben. */
const mayUndo = (v: Viewer, row: Row): boolean =>
  v.role === 'gm' ||
  (!v.preview &&
    !row['gm_only'] &&
    actingIds(v).includes(String(row['author_id'])) &&
    OWN_UNDO.has(String(row['cause'])));

function toEntry(v: Viewer, row: Row): SheetLogEntry {
  const undone = Boolean(row['undone']);
  const text = v.role === 'gm' ? row['changes'] : row['public_changes'];
  return {
    id: String(row['id']),
    at: Number(row['at']),
    author: String(row['author_name']),
    cause: row['cause'] as SheetCause,
    changes: parseJson<SheetChange[]>(text, []),
    undone,
    undo: !undone && row['undo'] !== null && mayUndo(v, row),
    elsewhere: Boolean(row['elsewhere']) && row['cause'] !== 'undo',
  };
}

interface LogCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  conn: Conn;
}

export function sendSheetLog({ db, rooms, advId, conn }: LogCtx, characterId: string): void {
  const c = getOne(db, 'characters', toCharacter, characterId, advId);
  // Fremde Bögen klingen wie unbekannte.
  if (!c || !maySee(conn.viewer, c)) throw new ActionError('notFound', { what: 'character' });
  const rows = db
    .prepare('SELECT * FROM sheet_log WHERE character_id = ? ORDER BY at DESC, rowid DESC')
    .all(characterId) as Row[];
  const entries = rows.map((r) => toEntry(conn.viewer, r)).filter((e) => e.changes.length > 0);
  rooms.send(conn, { type: 'sheetLog', characterId, entries });
}

/** Marken vergibt nur die SL: Zurücknehmen bringt einem Spieler keine ausgegebene wieder. */
function withoutLuckGain(c: Character, data: ColumnPatch): ColumnPatch {
  const kind = luckOf(c.templateId);
  if (!kind || data.patch.t !== 'object') return data;
  const { [kind]: luck, ...keys } = data.patch.keys;
  const worth = (v: unknown) => (v === true ? 1 : (fieldNumber(v) ?? 0));
  const gains = luck?.t === 'value' && worth(luck.b) > worth(luck.a);
  return gains ? { ...data, patch: { t: 'object', keys } } : data;
}

/** Stufe und Klasse müssen noch so sein wie nach dem Schritt, sonst bliebe ein halber Aufstieg. */
function requireSameLevel(db: Db, row: Row, c: Character, data: ColumnPatch | undefined): void {
  const keys = data?.patch.t === 'object' ? data.patch.keys : {};
  const moved = ['level', 'class'].some((k) => {
    const p = Object.hasOwn(keys, k) ? keys[k] : undefined;
    return p?.t === 'value' && String(p.a ?? '') !== String(c.values[k] ?? '');
  });
  const later =
    row['cause'] === 'levelUp' &&
    db
      .prepare(
        "SELECT 1 FROM sheet_log WHERE character_id = ? AND cause = 'levelUp' AND undone = 0 AND at > ?",
      )
      .get(c.id, Number(row['at']));
  if (moved || later) throw new ActionError('sheetUndoLater');
}

/** RK folgt der zurückgekehrten Ausrüstung. */
function settle(ctx: RevertCtx, before: Character): void {
  const now = getOne(ctx.db, 'characters', toCharacter, before.id, ctx.advId);
  if (!now) return;
  const ac = acAfterUpdate(before, now);
  if (Object.keys(ac).length === 0) return;
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ?')
    .run(JSON.stringify({ ...now.values, ...ac }), now.id);
  const after = getOne(ctx.db, 'characters', toCharacter, now.id, ctx.advId);
  if (after) ctx.rooms.broadcastEntity(ctx.advId, 'character', after);
}

/** Ins Protokoll gehört, was die Runde angeht; getippte Kleinigkeiten stehen im Verlauf. */
const ANNOUNCED: Partial<Record<SheetCause, readonly [key: string, text: string]>> = {
  levelUp: ['logSheetUndoLevel', 'Stufenaufstieg zurückgenommen'],
  rest: ['logSheetUndoRest', 'Rast zurückgenommen'],
};

export function undoSheetStep(
  ctx: RevertCtx & { viewer: Viewer; post: (m: NewMessage) => unknown },
  entryId: string,
): void {
  const { db, advId, viewer } = ctx;
  const row = db
    .prepare('SELECT * FROM sheet_log WHERE id = ? AND adventure_id = ?')
    .get(entryId, advId) as Row | undefined;
  const c = row ? getOne(db, 'characters', toCharacter, String(row['character_id']), advId) : null;
  // Was dieser Spieler nicht sieht oder nicht zurücknehmen darf, klingt wie unbekannt.
  if (!row || !c || !maySee(viewer, c) || !mayUndo(viewer, row))
    throw new ActionError('nothingToUndo');
  const step = parseJson<SheetUndo | null>(row['undo'], null);
  const stored = step?.sheet;
  const saved = stored?.tables.characters[c.id]?.cols;
  if (row['undone'] || !step || !stored || !saved) throw new ActionError('nothingToUndo');
  requireSameLevel(db, row, c, saved['data']);

  const cols: Record<string, ColumnPatch> = {
    ...saved,
    ...(saved['data'] && viewer.role !== 'gm' ? { data: withoutLuckGain(c, saved['data']) } : {}),
    ...(step.items
      ? {
          items: {
            json: true,
            patch: { t: 'value', b: revertItems(step.items, c.items), a: c.items },
          },
        }
      : {}),
  };
  const raw = db.prepare('SELECT * FROM characters WHERE id = ?').get(c.id) as Row;
  const next = revertRow(editionOf(ctx), 'characters', raw, cols);
  if (Object.entries(next).every(([k, v]) => !diffRow({ [k]: raw[k] }, { [k]: v })))
    throw new ActionError('sheetUndoStale');
  const tooLong = Object.values(next).some((v) => String(v ?? '').length > SHEET_MAX_CHARS);
  if (tooLong || parseJson<unknown[]>(next['items'], []).length > SHEET_ITEMS_MAX)
    throw new ActionError('sheetTooLarge');

  const undo = { ...stored, tables: { ...stored.tables, characters: { [c.id]: { cols } } } };
  revertChanges(ctx, undo, [], {
    save: () =>
      db.prepare('UPDATE sheet_log SET undone = 1, undo = NULL WHERE id = ?').run(entryId),
    announce: () => undefined,
  });
  settle(ctx, c);

  const note = ANNOUNCED[row['cause'] as SheetCause];
  if (!note) return;
  ctx.post({
    kind: 'system',
    text: `${c.name}: ${note[1]}.`,
    i18n: { key: note[0], params: { name: c.name } },
    roll: null,
    // NSC-Bögen kennen Spieler nicht.
    hidden: c.ownerPlayerId === null,
    characterName: null,
    target: null,
  });
}
