import {
  PARTY_COINS_MAX,
  PARTY_ITEMS_MAX,
  PARTY_QTY_MAX,
  SHEET_ITEMS_MAX,
  acAfterUpdate,
  addLoot,
  coinField,
  normalizeParty,
  partyMembers,
  sheetCount,
  splitEvenly,
  stackIndex,
  takePartyItem,
  type Character,
  type ClientMessage,
  type PartyItem,
  type PartyStash,
  type SheetItem,
  hasCharges,
  sameStats,
  statsField,
} from '@vtt/shared';
import { newId, tx, type Db } from './db';
import { getOne, parseJson, toCharacter } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError, SHEET_MAX_CHARS, type NewMessage } from './actions';
import { owns } from './standIn';

/**
 * Gruppenkasse und Gruppeninventar (`adventures.party`, shared/party.ts). Alle am Tisch dürfen
 * einzahlen, entnehmen und Gegenstände pflegen; Spieler bewegen Münzen/Gegenstände nur von bzw.
 * zu eigenen Charakteren. Verteilen der Kasse auf alle darf nur die SL.
 */

/** Gruppenrast (`party.rest`) läuft über actions.ts. */
export type PartyMessage = Exclude<
  Extract<ClientMessage, { type: `party.${string}` }>,
  { type: 'party.rest' }
>;

export interface PartyCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  post: (m: NewMessage) => void;
}

const COIN_ITEM = 'Münzen';

export function loadParty(db: Db, advId: string): PartyStash {
  const row = db.prepare('SELECT party FROM adventures WHERE id = ?').get(advId) as
    { party: string } | undefined;
  return normalizeParty(parseJson<unknown>(row?.party, {}));
}

function saveParty(ctx: PartyCtx, party: PartyStash): void {
  ctx.db
    .prepare('UPDATE adventures SET party = ? WHERE id = ?')
    .run(JSON.stringify(party), ctx.advId);
  ctx.rooms.broadcastParty(ctx.advId, party);
}

export const partyLog = (
  text: string,
  key: string,
  params: Record<string, string>,
): NewMessage => ({
  kind: 'system',
  text,
  i18n: { key, params },
  roll: null,
  hidden: false,
  characterName: null,
  target: null,
});

/** Spielercharakter, den der Viewer bewegen darf (SL: alle Spielerbögen, Spieler: eigene). */
export function memberSheet(ctx: PartyCtx, id: string): Character {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  // Spieler: unbekannt und fremd gleich beantworten (verrät keine NSC-IDs).
  if (!c)
    throw new ActionError(ctx.viewer.role === 'gm' ? 'notFound' : 'forbidden', {
      what: 'character',
    });
  if (ctx.viewer.role === 'gm' ? c.ownerPlayerId === null : !owns(ctx.viewer, c.ownerPlayerId))
    throw new ActionError('forbidden');
  return c;
}

export type Sheet = Pick<Character, 'values' | 'items'>;

/** `addLoot`, aber ohne stilles Kappen: zu viele Stück lehnt der Server ab. */
export function stackItem(items: readonly SheetItem[], item: Omit<PartyItem, 'id'>): SheetItem[] {
  const { name, qty, note, stats } = item;
  const i = stackIndex(items, item);
  if ((i >= 0 ? items[i]!.qty : 0) + qty > PARTY_QTY_MAX) throw new ActionError('invalidInput');
  if (i < 0 && items.length >= SHEET_ITEMS_MAX) throw new ActionError('tooManyItems');
  return addLoot(items, { name, qty, note, ...(stats ? { stats } : {}) });
}

/** Münzen im Bogen ändern (ohne Münzfeld: Gegenstand „Münzen“). Wirft bei zu wenig. */
export function sheetCoins(c: Character, s: Sheet, delta: number): Sheet {
  const field = coinField(c.templateId);
  if (field) {
    const raw = s.values[field];
    // Freitext im Münzfeld („12 GM“) nicht überschreiben.
    if (typeof raw === 'string' && raw.trim() !== '' && !Number.isFinite(Number(raw.trim())))
      throw new ActionError('invalidInput');
    const next = sheetCount(raw) + delta;
    if (next < 0) throw new ActionError('partyCoinsShort');
    if (next > PARTY_COINS_MAX) throw new ActionError('invalidInput');
    return { ...s, values: { ...s.values, [field]: next } };
  }
  if (delta > 0)
    return { ...s, items: stackItem(s.items, { name: COIN_ITEM, qty: delta, note: '' }) };
  const i = stackIndex(s.items, { name: COIN_ITEM, note: '' });
  const have = i >= 0 ? s.items[i]!.qty : 0;
  if (have + delta < 0) throw new ActionError('partyCoinsShort');
  const left = have + delta;
  return {
    ...s,
    items:
      left > 0
        ? s.items.map((it, j) => (j === i ? { ...it, qty: left } : it))
        : s.items.filter((_, j) => j !== i),
  };
}

/** RK folgt der Ausrüstung: abgegebene Rüstung zählt nicht mehr, ein Schutzring sofort. */
function valuesWithAc(ctx: Pick<PartyCtx, 'db' | 'advId'>, id: string, s: Sheet): Sheet['values'] {
  const before = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  return before ? { ...s.values, ...acAfterUpdate(before, { ...before, ...s }) } : s.values;
}

function writeSheets(ctx: Pick<PartyCtx, 'db' | 'advId'>, sheets: Map<string, Sheet>): void {
  const rows = [...sheets].map(([id, s]) => ({
    id,
    data: JSON.stringify(valuesWithAc(ctx, id, s)),
    items: JSON.stringify(s.items),
  }));
  if (rows.some((r) => r.data.length > SHEET_MAX_CHARS || r.items.length > SHEET_MAX_CHARS))
    throw new ActionError('sheetTooLarge');
  const stmt = ctx.db.prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?');
  for (const r of rows) stmt.run(r.data, r.items, r.id);
}

function broadcastSheets(
  ctx: Pick<PartyCtx, 'db' | 'rooms' | 'advId'>,
  ids: Iterable<string>,
): void {
  for (const id of ids) {
    const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
    if (c) ctx.rooms.broadcastEntity(ctx.advId, 'character', c);
  }
}

/** Münzen und Gegenstände zur Gruppe legen; Gleiches wird aufgestockt. */
export function stashInParty(
  party: PartyStash,
  coins: number,
  items: readonly Omit<PartyItem, 'id'>[],
): PartyStash {
  if (party.coins + coins > PARTY_COINS_MAX) throw new ActionError('invalidInput');
  const list = items.reduce<PartyItem[]>((acc, it) => {
    const key = it.name.toLocaleLowerCase();
    const same = acc.find(
      (x) =>
        x.name.toLocaleLowerCase() === key &&
        x.note === it.note &&
        !hasCharges(it.stats) &&
        sameStats(x.stats, it.stats),
    );
    if ((same?.qty ?? 0) + it.qty > PARTY_QTY_MAX) throw new ActionError('invalidInput');
    if (same) return acc.map((x) => (x === same ? { ...x, qty: x.qty + it.qty } : x));
    return [
      ...acc,
      { id: newId(), name: it.name, qty: it.qty, note: it.note, ...statsField(it.stats) },
    ];
  }, party.items);
  if (list.length > PARTY_ITEMS_MAX) throw new ActionError('partyFull');
  return { coins: party.coins + coins, items: list };
}

/**
 * Bögen und Kasse (null = unverändert) gemeinsam speichern: keine halbe Buchung. `also` läuft in
 * derselben Transaktion.
 */
export function commitParty(
  ctx: Pick<PartyCtx, 'db' | 'rooms' | 'advId'>,
  party: PartyStash | null,
  sheets: Map<string, Sheet>,
  also?: () => void,
): void {
  tx(ctx.db, () => {
    writeSheets(ctx, sheets);
    if (party)
      ctx.db
        .prepare('UPDATE adventures SET party = ? WHERE id = ?')
        .run(JSON.stringify(party), ctx.advId);
    also?.();
  });
  broadcastSheets(ctx, sheets.keys());
  if (party) ctx.rooms.broadcastParty(ctx.advId, party);
}

function moveCoins(ctx: PartyCtx, party: PartyStash, delta: number, characterId?: string): void {
  const coins = party.coins + delta;
  if (coins < 0) throw new ActionError('partyCoinsShort');
  if (coins > PARTY_COINS_MAX) throw new ActionError('invalidInput');
  const next = { ...party, coins };
  const who = ctx.viewer.name;
  const p = { who, n: String(Math.abs(delta)), total: String(coins) };
  if (!characterId) {
    saveParty(ctx, next);
    ctx.post(
      delta > 0
        ? partyLog(
            `${who} legt ${p.n} Münzen in die Gruppenkasse (jetzt ${p.total}).`,
            'logPartyIn',
            p,
          )
        : partyLog(
            `${who} nimmt ${p.n} Münzen aus der Gruppenkasse (jetzt ${p.total}).`,
            'logPartyOut',
            p,
          ),
    );
    return;
  }
  const c = memberSheet(ctx, characterId);
  const sheet = sheetCoins(c, c, -delta);
  commitParty(ctx, next, new Map([[c.id, sheet]]));
  const q = { ...p, name: c.name };
  ctx.post(
    delta > 0
      ? partyLog(
          `${c.name} zahlt ${q.n} Münzen in die Gruppenkasse ein (jetzt ${q.total}).`,
          'logPartyFrom',
          q,
        )
      : partyLog(
          `${c.name} erhält ${q.n} Münzen aus der Gruppenkasse (jetzt ${q.total}).`,
          'logPartyTo',
          q,
        ),
  );
}

function split(ctx: PartyCtx, party: PartyStash): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  if (party.coins <= 0) throw new ActionError('partyEmpty');
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND owner_player_id IS NOT NULL')
    .all(ctx.advId) as Record<string, unknown>[];
  const members = partyMembers(rows.map(toCharacter));
  if (members.length === 0) throw new ActionError('partyNoMembers');
  const shares = splitEvenly(party.coins, members.length);
  const sheets = new Map<string, Sheet>(
    members.map((c, i) => [c.id, sheetCoins(c, c, shares[i]!)]),
  );
  commitParty(ctx, { ...party, coins: 0 }, sheets);
  const p = { n: String(party.coins), names: members.map((c) => c.name).join(', ') };
  ctx.post(partyLog(`Gruppenkasse verteilt: ${p.n} Münzen an ${p.names}.`, 'logPartySplit', p));
}

function saveItem(
  ctx: PartyCtx,
  party: PartyStash,
  input: Omit<PartyItem, 'id'> & { id?: string },
): void {
  const known = input.id ? party.items.find((it) => it.id === input.id) : undefined;
  if (input.id && !known) throw new ActionError('notFound', { what: 'partyItem' });
  if (!known && party.items.length >= PARTY_ITEMS_MAX) throw new ActionError('partyFull');
  const secret = known?.stats?.secret;
  const item: PartyItem = {
    // Den Decknamen vergibt die SL.
    name: secret ? known.name : input.name,
    // Ladungen gehören zum Stück: Stückzahl erhöhen würde sie vermehren. Unerkanntes ebenso.
    qty: known && (secret || hasCharges(known.stats)) ? Math.min(input.qty, known.qty) : input.qty,
    note: input.note,
    id: known?.id ?? newId(),
    // Werte kommen nur aus Bögen und Beute, nicht aus dem Formular.
    ...statsField(known?.stats),
  };
  saveParty(ctx, {
    ...party,
    items: known
      ? party.items.map((it) => (it.id === item.id ? item : it))
      : [...party.items, item],
  });
}

function giveItem(
  ctx: PartyCtx,
  party: PartyStash,
  id: string,
  characterId: string,
  qty?: number,
): void {
  const item = party.items.find((it) => it.id === id);
  if (!item) throw new ActionError('notFound', { what: 'partyItem' });
  const n = Math.min(qty ?? item.qty, item.qty);
  const c = memberSheet(ctx, characterId);
  const sheet = { ...c, items: stackItem(c.items, { ...item, qty: n }) };
  commitParty(
    ctx,
    { ...party, items: takePartyItem(party.items, id, n) },
    new Map([[c.id, sheet]]),
  );
  const p = { name: c.name, item: item.name, qty: String(n) };
  ctx.post(
    partyLog(`${p.name} nimmt ${p.qty}× ${p.item} aus dem Gruppeninventar.`, 'logPartyGive', p),
  );
}

export function handleParty(ctx: PartyCtx, msg: PartyMessage): void {
  const party = loadParty(ctx.db, ctx.advId);
  switch (msg.type) {
    case 'party.coins':
      return moveCoins(ctx, party, msg.delta, msg.characterId);
    case 'party.split':
      return split(ctx, party);
    case 'party.item.save':
      return saveItem(ctx, party, msg.item);
    case 'party.item.remove':
      if (!party.items.some((it) => it.id === msg.id))
        throw new ActionError('notFound', { what: 'partyItem' });
      return saveParty(ctx, { ...party, items: party.items.filter((it) => it.id !== msg.id) });
    case 'party.item.give':
      return giveItem(ctx, party, msg.id, msg.characterId, msg.qty);
  }
}
