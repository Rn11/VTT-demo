import {
  LORE_GM_AUTHOR,
  LORE_REMARKS_MAX,
  MAX_LORE,
  type ClientMessage,
  type LoreEntry,
  type LoreRemark,
} from '@vtt/shared';
import { newId, tx, type Db } from './db';
import { getAssetRow, getOne, toLore } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

export type LoreMessage = Extract<ClientMessage, { type: `lore.${string}` }>;

interface LoreCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

const missing = (what: 'lore' | 'image'): never => {
  throw new ActionError('notFound', { what });
};

/** Bild und Ort müssen aus diesem Abenteuer stammen; ein Ort liegt nicht in sich selbst. */
function checkLinks(
  { db, advId }: LoreCtx,
  { assetId, placeId }: Partial<Pick<LoreEntry, 'assetId' | 'placeId'>>,
  self: string | null,
): void {
  if (assetId) {
    const asset = getAssetRow(db, assetId);
    if (asset?.adventureId !== advId || asset.kind !== 'image') missing('image');
  }
  if (placeId) {
    const place = getOne(db, 'lore', toLore, placeId, advId);
    if (place?.kind !== 'place' || placeId === self) missing('lore');
  }
}

function save(db: Db, e: LoreEntry): void {
  db.prepare(
    'UPDATE lore SET kind = ?, name = ?, line = ?, asset_id = ?, place_id = ?, day = ?, gm_text = ?, shown = ? WHERE id = ?',
  ).run(e.kind, e.name, e.line, e.assetId, e.placeId, e.day, e.gmText, e.shown ? 1 : 0, e.id);
}

function create(ctx: LoreCtx, msg: Extract<LoreMessage, { type: 'lore.create' }>): void {
  const { db, rooms, advId } = ctx;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM lore WHERE adventure_id = ?').get(advId) as {
    n: number;
  };
  if (Number(n) >= MAX_LORE) throw new ActionError('tooManyLore');
  checkLinks(ctx, msg, null);
  const id = newId();
  db.prepare(
    'INSERT INTO lore (id, adventure_id, kind, name, line, asset_id, place_id, day, gm_text, shown) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    advId,
    msg.kind,
    msg.name,
    msg.line,
    msg.assetId,
    msg.placeId,
    msg.day,
    msg.gmText,
    msg.shown ? 1 : 0,
  );
  rooms.broadcastLore(advId, [id]);
}

/** Verknüpfungen auf einen Ort lösen, den es nicht mehr gibt; liefert die betroffenen Einträge. */
function unlinkPlace({ db, advId }: LoreCtx, placeId: string): string[] {
  const rows = db
    .prepare('UPDATE lore SET place_id = NULL WHERE adventure_id = ? AND place_id = ? RETURNING id')
    .all(advId, placeId) as { id: string }[];
  return rows.map((r) => String(r.id));
}

function update(
  ctx: LoreCtx,
  old: LoreEntry,
  { type: _type, ...patch }: Extract<LoreMessage, { type: 'lore.update' }>,
): void {
  checkLinks(ctx, patch, old.id);
  const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  const next: LoreEntry = { ...old, ...given };
  const freed = tx(ctx.db, () => {
    save(ctx.db, next);
    return old.kind === 'place' && next.kind !== 'place' ? unlinkPlace(ctx, old.id) : [];
  });
  ctx.rooms.broadcastLore(ctx.advId, [old.id, ...freed]);
}

function changeRemarks(
  { db, rooms, advId }: LoreCtx,
  entry: LoreEntry,
  remarks: LoreRemark[],
): void {
  db.prepare('UPDATE lore SET remarks = ? WHERE id = ?').run(JSON.stringify(remarks), entry.id);
  rooms.broadcastLore(advId, [entry.id]);
}

function remark(
  ctx: LoreCtx,
  entry: LoreEntry,
  msg: Extract<LoreMessage, { type: 'lore.remark' }>,
): void {
  const { viewer } = ctx;
  const authorId = viewer.role === 'gm' ? LORE_GM_AUTHOR : viewer.playerId;
  if (msg.remarkId === undefined) {
    if (entry.remarks.length >= LORE_REMARKS_MAX) throw new ActionError('tooManyRemarks');
    const added = { id: newId(), authorId, author: viewer.name, text: msg.text };
    return changeRemarks(ctx, entry, [...entry.remarks, added]);
  }
  // Ändern nur selbst, auch die SL: Sonst stünden ihre Worte unter fremdem Namen.
  if (!entry.remarks.some((r) => r.id === msg.remarkId && r.authorId === authorId)) missing('lore');
  changeRemarks(
    ctx,
    entry,
    entry.remarks.map((r) => (r.id === msg.remarkId ? { ...r, text: msg.text } : r)),
  );
}

/**
 * Personen und Orte. Einträge pflegt nur die SL (`PLAYER_ACTIONS` lässt Spieler nicht heran);
 * Spieler schreiben Anmerkungen an Aufgedecktes. Verborgene IDs enden für sie wie unbekannte.
 */
export function handleLore(ctx: LoreCtx, msg: LoreMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (msg.type === 'lore.create') return create(ctx, msg);
  const entry = getOne(db, 'lore', toLore, msg.id, advId);
  if (!entry || (viewer.role !== 'gm' && !entry.shown)) return missing('lore');
  switch (msg.type) {
    case 'lore.update':
      return update(ctx, entry, msg);
    case 'lore.delete': {
      const freed = tx(db, () => {
        db.prepare('DELETE FROM lore WHERE id = ?').run(entry.id);
        return unlinkPlace(ctx, entry.id);
      });
      rooms.broadcastRemove(advId, 'lore', entry.id);
      rooms.broadcastLore(advId, freed);
      return;
    }
    case 'lore.remark':
      return remark(ctx, entry, msg);
    case 'lore.unremark': {
      const gone = entry.remarks.find((r) => r.id === msg.remarkId);
      if (!gone || (viewer.role !== 'gm' && gone.authorId !== viewer.playerId))
        return missing('lore');
      return changeRemarks(
        ctx,
        entry,
        entry.remarks.filter((r) => r !== gone),
      );
    }
  }
}
