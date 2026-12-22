import {
  OFFERS_MAX,
  PARTY_TARGET,
  itemStats,
  offerOf,
  offeredIndex,
  sameStats,
  statsField,
  takeSheetItem,
  type Character,
  type ClientMessage,
  type ItemOffer,
  type PartyItem,
} from '@vtt/shared';
import { newId } from './db';
import { getAdventure, getOne, toCharacter } from './repo';
import { ActionError } from './actions';
import { commitParty, loadParty, partyLog, stackItem, stashInParty, type PartyCtx } from './party';

/**
 * Gegenstände weitergeben (shared/offers.ts). Der Gegenstand bleibt bis zur Annahme beim Geber:
 * So geht nichts verloren, wenn ein Angebot liegen bleibt oder ein Bogen gelöscht wird.
 */

export type OfferMessage = Extract<ClientMessage, { type: `item.${string}` }>;
type GiveMessage = Extract<OfferMessage, { type: 'item.give' }>;

const sheet = (ctx: PartyCtx, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

const loadOffers = (ctx: Store): ItemOffer[] => getAdventure(ctx.db, ctx.advId)?.offers ?? [];

type Store = Pick<PartyCtx, 'db' | 'rooms' | 'advId'>;

function writeOffers(ctx: Store, offers: readonly ItemOffer[]): void {
  ctx.db
    .prepare('UPDATE adventures SET item_offers = ? WHERE id = ?')
    .run(JSON.stringify(offers), ctx.advId);
}

function saveOffers(ctx: Store, offers: readonly ItemOffer[]): void {
  writeOffers(ctx, offers);
  ctx.rooms.broadcastOffers(ctx.advId);
}

/** Bogen gelöscht oder neuer Besitzer: Angebote ohne zwei Spielercharaktere fallen weg. */
export function refreshOffers(ctx: Store): void {
  const offers = loadOffers(ctx);
  if (offers.length === 0) return;
  const played = new Set(
    (
      ctx.db
        .prepare('SELECT id FROM characters WHERE adventure_id = ? AND owner_player_id IS NOT NULL')
        .all(ctx.advId) as { id: string }[]
    ).map((r) => r.id),
  );
  saveOffers(
    ctx,
    offers.filter((o) => played.has(o.fromId) && played.has(o.toId)),
  );
}

/** Buchen: aus dem einen Bogen in den anderen, dazu Protokoll. */
function transfer(
  ctx: PartyCtx,
  from: Character,
  to: Character,
  index: number,
  qty: number,
  also?: () => void,
): void {
  const it = from.items[index]!;
  // Werte immer mitgeben (auch leer): gestapelt wird nur auf wirklich Gleiches.
  const moved = { name: it.name, qty, note: it.note, stats: itemStats(it) };
  commitParty(
    ctx,
    null,
    new Map([
      [from.id, { values: from.values, items: takeSheetItem(from.items, index, qty) }],
      [to.id, { values: to.values, items: stackItem(to.items, moved) }],
    ]),
    also,
  );
  const p = { from: from.name, name: to.name, item: it.name, qty: String(qty) };
  // NSC-Bögen kennen Spieler nicht: Geber dann nicht nennen.
  const log =
    from.ownerPlayerId === null
      ? partyLog(`${p.name} erhält ${p.qty}× ${p.item}.`, 'logRewardLoot', {
          name: p.name,
          item: p.item,
          qty: p.qty,
        })
      : partyLog(`${p.from} gibt ${p.name} ${p.qty}× ${p.item}.`, 'logItemGiven', p);
  ctx.post({ ...log, about: from.ownerPlayerId === null ? to.id : [from.id, to.id] });
}

function giveToParty(ctx: PartyCtx, from: Character, index: number, qty: number): void {
  const it = from.items[index]!;
  const item: Omit<PartyItem, 'id'> = {
    name: it.name,
    qty,
    note: it.note,
    ...statsField(itemStats(it)),
  };
  const party = stashInParty(loadParty(ctx.db, ctx.advId), 0, [item]);
  const items = takeSheetItem(from.items, index, qty);
  commitParty(ctx, party, new Map([[from.id, { values: from.values, items }]]));
  const p = { item: it.name, qty: String(qty) };
  ctx.post(
    from.ownerPlayerId === null
      ? partyLog(`Ins Gruppeninventar: ${p.qty}× ${p.item}.`, 'logRewardPartyLoot', p)
      : partyLog(`${from.name} legt ${p.qty}× ${p.item} ins Gruppeninventar.`, 'logItemToParty', {
          ...p,
          name: from.name,
        }),
  );
}

function give(ctx: PartyCtx, msg: GiveMessage): void {
  const v = ctx.viewer;
  const from = sheet(ctx, msg.characterId);
  if (v.role !== 'gm' && from?.ownerPlayerId !== v.playerId) throw new ActionError('forbidden');
  if (!from) throw new ActionError('notFound', { what: 'character' });
  const it = from.items[msg.index];
  if (!it || it.kind !== 'item' || it.name !== msg.name || it.qty < msg.qty)
    throw new ActionError('itemGone');
  if (msg.to === PARTY_TARGET) return giveToParty(ctx, from, msg.index, msg.qty);
  const to = sheet(ctx, msg.to);
  // Unbekannt und NSC gleich beantworten (verrät keine NSC-IDs).
  if (!to || to.ownerPlayerId === null || to.id === from.id) throw new ActionError('forbidden');
  if (v.role === 'gm' || to.ownerPlayerId === v.playerId)
    return transfer(ctx, from, to, msg.index, msg.qty);
  const offer = offerOf(it, { id: newId(), fromId: from.id, toId: to.id, qty: msg.qty });
  const offers = loadOffers(ctx);
  // Dasselbe noch einmal angeboten: neue Anzahl ersetzt die alte.
  const others = offers.filter(
    (o) =>
      o.fromId !== offer.fromId ||
      o.toId !== offer.toId ||
      o.name !== offer.name ||
      o.note !== offer.note ||
      !sameStats(o.stats, offer.stats),
  );
  if (others.filter((o) => o.fromId === from.id).length >= OFFERS_MAX)
    throw new ActionError('tooManyOffers');
  saveOffers(ctx, [...others, offer]);
}

function accept(ctx: PartyCtx, offer: ItemOffer, from: Character, to: Character): void {
  const rest = loadOffers(ctx).filter((o) => o.id !== offer.id);
  const index = offeredIndex(from.items, offer);
  if (index < 0) {
    saveOffers(ctx, rest);
    throw new ActionError('offerGone');
  }
  transfer(ctx, from, to, index, offer.qty, () => writeOffers(ctx, rest));
  ctx.rooms.broadcastOffers(ctx.advId);
}

export function handleOffer(ctx: PartyCtx, msg: OfferMessage): void {
  if (msg.type === 'item.give') return give(ctx, msg);
  const me = ctx.viewer.role === 'player' ? ctx.viewer.playerId : null;
  const offers = loadOffers(ctx);
  const offer = offers.find((o) => o.id === msg.id);
  const from = offer && sheet(ctx, offer.fromId);
  const to = offer && sheet(ctx, offer.toId);
  // Fremde Angebote gelten als nicht vorhanden.
  if (!me || !offer || !from?.ownerPlayerId || !to?.ownerPlayerId)
    throw new ActionError('offerGone');
  const receives = to.ownerPlayerId === me;
  if (msg.type === 'item.accept') {
    if (!receives) throw new ActionError('offerGone');
    return accept(ctx, offer, from, to);
  }
  if (!receives && from.ownerPlayerId !== me) throw new ActionError('offerGone');
  saveOffers(
    ctx,
    offers.filter((o) => o.id !== offer.id),
  );
  if (!receives) return;
  const p = { from: from.name, name: to.name, item: offer.name, qty: String(offer.qty) };
  ctx.post({
    ...partyLog(`${p.name} lehnt ab: ${p.qty}× ${p.item} von ${p.from}.`, 'logItemDeclined', p),
    about: [from.id, to.id],
  });
}
