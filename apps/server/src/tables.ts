import { randomInt } from 'node:crypto';
import {
  alignImages,
  alignRowValues,
  DiceError,
  isTableDice,
  openRows,
  parseDice,
  rollOnTable,
  TABLE_EVENT_KEY,
  type ClientMessage,
  type Rng,
  type RollTable,
  type ServerMessage,
  type TableProposal,
} from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getAssetRow, getOne, toRollTable } from './repo';
import type { Rooms } from './rooms';
import { ActionError, type NewMessage } from './actions';

export type TableMessage = Extract<ClientMessage, { type: `table.${string}` }>;

export interface TableCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  post: (m: NewMessage) => void;
  /** Antwort nur an die anfragende Verbindung. */
  reply: (m: ServerMessage) => void;
}

const clean = (rows: string[]) => rows.map((r) => r.trim()).filter(Boolean);

/** Offene Vorschläge, bis sie übernommen werden; die ältesten verfallen. */
const MAX_PENDING = 500;
const pending = new Map<string, { advId: string; proposal: TableProposal; drawn: DrawnRow[] }>();

/** Gezogene Zeile samt Text: Bis zur Übernahme kann die Tabelle bearbeitet worden sein. */
interface DrawnRow {
  tableId: string;
  index: number;
  row: string;
}

function remember(advId: string, proposal: TableProposal, drawn: DrawnRow[]): void {
  const oldest = pending.keys().next();
  if (pending.size >= MAX_PENDING && !oldest.done) pending.delete(oldest.value);
  pending.set(proposal.resultId, { advId, proposal, drawn });
}

/** Wartet dieses Ergebnis noch auf die Übernahme? */
export function isPending(advId: string, tableId: string, resultId: string): boolean {
  const found = pending.get(resultId);
  return found?.advId === advId && found.proposal.tableId === tableId;
}

const rng: Rng = (sides) => randomInt(1, sides + 1);

const allTables = (db: Db, advId: string): RollTable[] =>
  db
    .prepare('SELECT * FROM roll_tables WHERE adventure_id = ? ORDER BY name')
    .all(advId)
    .map(toRollTable);

/** Lässt sich auf dieser Tabelle noch würfeln (vorhanden, nicht leer, nicht ausgezogen)? */
export function drawableTable(db: Db, advId: string, id: string): boolean {
  const table = getOne(db, 'roll_tables', toRollTable, id, advId);
  return !!table && openRows(table).length > 0;
}

const isImageOf = (db: Db, advId: string, assetId: string): boolean => {
  const a = getAssetRow(db, assetId);
  return a !== null && a.adventureId === advId && a.kind === 'image';
};

/** Prüft den Würfelausdruck einer Tabelle (Fehlertext kommt vom Würfel-Parser). */
function checkDice(dice: string): string {
  if (isTableDice(dice)) return dice;
  try {
    parseDice(dice);
  } catch (err) {
    if (err instanceof DiceError) throw new ActionError(err.code, err.params);
    throw err;
  }
  throw new ActionError('diceBadExpr');
}

export function handleTable(ctx: TableCtx, msg: TableMessage): void {
  const { db, rooms, advId } = ctx;
  const table = (id: string) =>
    getOne(db, 'roll_tables', toRollTable, id, advId) ??
    (() => {
      throw new ActionError('notFound', { what: 'table' });
    })();

  const setUsed = (id: string, used: boolean[]) => {
    db.prepare('UPDATE roll_tables SET used = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(used),
      Date.now(),
      id,
    );
    rooms.broadcastEntity(advId, 'rollTable', table(id));
  };
  /** Gezogene Zeilen abhaken; verschobene über ihren Text finden, gelöschte auslassen. */
  const tickOff = (drawn: readonly DrawnRow[]) => {
    for (const d of drawn) {
      const t = getOne(db, 'roll_tables', toRollTable, d.tableId, advId);
      if (!t?.once) continue;
      const at =
        t.rows[d.index] === d.row
          ? d.index
          : t.rows.findIndex((row, i) => row === d.row && !t.used[i]);
      if (at >= 0 && !t.used[at])
        setUsed(
          t.id,
          t.used.map((u, i) => u || i === at),
        );
    }
  };

  switch (msg.type) {
    case 'table.create': {
      const id = newId();
      db.prepare(
        'INSERT INTO roll_tables (id, adventure_id, name, rows, dice, once, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id,
        advId,
        msg.name,
        JSON.stringify(clean(msg.rows)),
        checkDice(msg.dice ?? ''),
        msg.once ? 1 : 0,
        Date.now(),
      );
      rooms.broadcastEntity(advId, 'rollTable', table(id));
      return;
    }
    case 'table.update': {
      const t = table(msg.id);
      const rows = msg.rows ? clean(msg.rows) : t.rows;
      db.prepare(
        'UPDATE roll_tables SET name = ?, rows = ?, dice = ?, images = ?, once = ?, used = ?, updated_at = ? WHERE id = ?',
      ).run(
        msg.name ?? t.name,
        JSON.stringify(rows),
        msg.dice === undefined ? t.dice : checkDice(msg.dice),
        JSON.stringify(alignImages(t.rows, t.images, rows)),
        (msg.once ?? t.once) ? 1 : 0,
        JSON.stringify(alignRowValues(t.rows, t.used, rows, false)),
        Date.now(),
        msg.id,
      );
      rooms.broadcastEntity(advId, 'rollTable', table(msg.id));
      return;
    }
    case 'table.delete':
      table(msg.id);
      db.prepare('DELETE FROM roll_tables WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'rollTable', msg.id);
      return;
    case 'table.image': {
      const t = table(msg.id);
      if (msg.index >= t.rows.length) throw new ActionError('notFound', { what: 'table' });
      if (msg.assetId && !isImageOf(db, advId, msg.assetId))
        throw new ActionError('notFound', { what: 'image' });
      const images = t.images.map((old, i) => (i === msg.index ? msg.assetId : old));
      db.prepare('UPDATE roll_tables SET images = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(images),
        Date.now(),
        msg.id,
      );
      rooms.broadcastEntity(advId, 'rollTable', table(msg.id));
      return;
    }
    case 'table.mark': {
      const t = table(msg.id);
      if (msg.index >= t.rows.length) throw new ActionError('notFound', { what: 'table' });
      setUsed(
        msg.id,
        t.used.map((old, i) => (i === msg.index ? msg.used : old)),
      );
      return;
    }
    case 'table.reset':
      setUsed(
        msg.id,
        table(msg.id).used.map(() => false),
      );
      return;
    case 'table.roll': {
      const t = table(msg.id);
      if (t.rows.length === 0) throw new ActionError('tableEmpty');
      if (msg.index !== undefined && msg.index >= t.rows.length)
        throw new ActionError('notFound', { what: 'table' });
      if (msg.index === undefined && openRows(t).length === 0)
        throw new ActionError('tableAllDrawn');
      const { drawn, ...outcome } = rollOnTable(t, allTables(db, advId), rng, msg.index);
      const proposal = { ...outcome, tableId: t.id, resultId: newId(), hidden: msg.hidden };
      const drawnRows = drawn.map((d) => ({
        tableId: d.table.id,
        index: d.index,
        row: d.table.rows[d.index]!,
      }));
      if (msg.loot) {
        tickOff(drawnRows);
        ctx.reply({ type: 'tableResult', ...proposal, loot: true });
        return;
      }
      // Nur ein Vorschlag an die würfelnde SL; ins Protokoll kommt erst die Übernahme.
      remember(advId, proposal, drawnRows);
      ctx.reply({ type: 'tableResult', ...proposal });
      return;
    }
    case 'table.accept': {
      const t = table(msg.id);
      const found = pending.get(msg.resultId);
      if (!found || found.advId !== advId || found.proposal.tableId !== t.id)
        throw new ActionError('tableResultGone');
      pending.delete(msg.resultId);
      tickOff(found.drawn);
      const { text, image } = found.proposal;
      ctx.post({
        kind: 'event',
        text: `${t.name}: ${text}`,
        i18n: { key: TABLE_EVENT_KEY, params: { table: t.name, result: text } },
        roll: null,
        hidden: msg.hidden,
        characterName: null,
        target: null,
        // Das Bild kann seit dem Wurf gelöscht worden sein.
        ...(image && isImageOf(db, advId, image) ? { image } : {}),
      });
      return;
    }
  }
}
