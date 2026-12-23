import {
  PARTY_QTY_MAX,
  PARTY_TARGET,
  SHOPS_MAX,
  SHOP_BUY_PCT,
  SHOP_CHARGED_MAX,
  SHOP_SELL_PCT,
  SHOP_WARES_MAX,
  adventureSystem,
  basePriceOf,
  buyTotal,
  hasCharges,
  itemStats,
  partyMembers,
  sameStats,
  sameWare,
  sellTotal,
  statsField,
  takePartyItem,
  takeSheetItem,
  type Character,
  type ClientMessage,
  type PartyItem,
  type PartyStash,
  type Shop,
  type ShopWare,
  type WareInput,
} from '@vtt/shared';
import { newId } from './db';
import { getAdventure, toCharacter } from './repo';
import { ActionError } from './actions';
import { checkStats } from './loot';
import {
  commitParty,
  loadParty,
  memberSheet,
  partyLog,
  sheetCoins,
  stackItem,
  stashInParty,
  type PartyCtx,
  type Sheet,
} from './party';

/**
 * Händler (`adventures.shops`, shared/shops.ts): Die SL legt Läden an, bestückt und öffnet sie;
 * gehandelt wird nur in offenen. Preis, Bestand, Münzen und Inventar rechnet und bucht der Server
 * in einer Transaktion.
 */

export type ShopMessage = Extract<ClientMessage, { type: `shop.${string}` }>;
type BuyMessage = Extract<ShopMessage, { type: 'shop.buy' }>;
type SellMessage = Extract<ShopMessage, { type: 'shop.sell' }>;
type EditMessage = Exclude<ShopMessage, BuyMessage | SellMessage>;
type SetMessage = Extract<ShopMessage, { type: 'shop.set' }>;

const loadShops = (ctx: PartyCtx): Shop[] => getAdventure(ctx.db, ctx.advId)?.shops ?? [];

function writeShops(ctx: PartyCtx, shops: readonly Shop[]): void {
  ctx.db
    .prepare('UPDATE adventures SET shops = ? WHERE id = ?')
    .run(JSON.stringify(shops), ctx.advId);
}

function saveShops(ctx: PartyCtx, shops: Shop[]): void {
  writeShops(ctx, shops);
  ctx.rooms.broadcastShops(ctx.advId, shops);
}

const swap = (shops: readonly Shop[], shop: Shop): Shop[] =>
  shops.map((s) => (s.id === shop.id ? shop : s));

function newWares(wares: readonly WareInput[]): ShopWare[] {
  return wares.map(({ stats, ...w }) => {
    checkStats(w.name, stats);
    return { ...w, id: newId(), ...statsField(stats) };
  });
}

function setShop(ctx: PartyCtx, shops: readonly Shop[], shop: Shop, msg: SetMessage): void {
  const next: Shop = {
    ...shop,
    name: msg.name ?? shop.name,
    open: msg.open ?? shop.open,
    buyPct: msg.buyPct ?? shop.buyPct,
    sellPct: msg.sellPct ?? shop.sellPct,
  };
  saveShops(ctx, swap(shops, next));
  if (next.open && !shop.open)
    ctx.post(partyLog(`Laden geöffnet: ${next.name}.`, 'logShopOpen', { shop: next.name }));
}

/** Eine Ware ersetzen (Unerkanntes verdecken bzw. erkennen); nur für die SL aufrufen. */
export function changeWare(
  ctx: PartyCtx,
  shopId: string,
  wareId: string,
  change: (w: ShopWare) => ShopWare,
): void {
  const shops = loadShops(ctx);
  const shop = shops.find((s) => s.id === shopId);
  if (!shop) throw new ActionError('notFound', { what: 'shop' });
  if (!shop.wares.some((w) => w.id === wareId)) throw new ActionError('notFound', { what: 'ware' });
  const wares = shop.wares.map((w) => (w.id === wareId ? change(w) : w));
  saveShops(ctx, swap(shops, { ...shop, wares }));
}

function edit(ctx: PartyCtx, msg: EditMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const shops = loadShops(ctx);
  if (msg.type === 'shop.create') {
    if (shops.length >= SHOPS_MAX) throw new ActionError('tooManyShops');
    const shop: Shop = {
      id: newId(),
      name: msg.name,
      open: false,
      buyPct: SHOP_BUY_PCT,
      sellPct: SHOP_SELL_PCT,
      wares: newWares(msg.wares),
    };
    return saveShops(ctx, [...shops, shop]);
  }
  const shop = shops.find((s) => s.id === msg.id);
  if (!shop) throw new ActionError('notFound', { what: 'shop' });
  switch (msg.type) {
    case 'shop.set':
      return setShop(ctx, shops, shop, msg);
    case 'shop.remove':
      return saveShops(
        ctx,
        shops.filter((s) => s.id !== shop.id),
      );
    case 'shop.ware.add': {
      const wares = [...shop.wares, ...newWares(msg.wares)];
      if (wares.length > SHOP_WARES_MAX) throw new ActionError('shopFull');
      return saveShops(ctx, swap(shops, { ...shop, wares }));
    }
    case 'shop.ware.set':
    case 'shop.ware.remove': {
      if (!shop.wares.some((w) => w.id === msg.wareId))
        throw new ActionError('notFound', { what: 'ware' });
      const wares = shop.wares.flatMap((w) => {
        if (w.id !== msg.wareId) return [w];
        if (msg.type === 'shop.ware.remove') return [];
        return [
          {
            ...w,
            price: msg.price === undefined ? w.price : msg.price,
            stock: msg.stock === undefined ? w.stock : msg.stock,
          },
        ];
      });
      return saveShops(ctx, swap(shops, { ...shop, wares }));
    }
  }
}

/** Offener Laden; unbekannt und geschlossen gleich beantworten (verrät keine Vorbereitung). */
function openShop(shops: readonly Shop[], id: string): Shop {
  const shop = shops.find((s) => s.id === id);
  if (!shop?.open) throw new ActionError('shopClosed');
  return shop;
}

/** Bögen, Kasse und Laden gemeinsam buchen, danach den Laden verteilen. */
function commitTrade(
  ctx: PartyCtx,
  shops: Shop[],
  party: PartyStash | null,
  sheets: Map<string, Sheet>,
): void {
  commitParty(ctx, party, sheets, () => writeShops(ctx, shops));
  ctx.rooms.broadcastShops(ctx.advId, shops);
}

/** Gekauftes als Einträge: mit Ladungen jedes Stück für sich, sonst ein Stapel. */
function boughtItems(ware: ShopWare, qty: number): Omit<PartyItem, 'id'>[] {
  const item = { name: ware.name, note: ware.note, stats: ware.stats ?? {} };
  if (!hasCharges(ware.stats)) return [{ ...item, qty }];
  if (qty > SHOP_CHARGED_MAX) throw new ActionError('invalidInput');
  return Array.from({ length: qty }, () => ({ ...item, qty: 1 }));
}

function buy(ctx: PartyCtx, msg: BuyMessage): void {
  const shops = loadShops(ctx);
  const shop = openShop(shops, msg.id);
  const ware = shop.wares.find((w) => w.id === msg.wareId);
  if (!ware || (ware.stock !== null && ware.stock < msg.qty)) throw new ActionError('shopSoldOut');
  const cost = buyTotal(shop, ware, msg.qty);
  if (cost === null) throw new ActionError('shopNoPrice');
  if (cost !== msg.total) throw new ActionError('shopPriceChanged');
  const items = boughtItems(ware, msg.qty);
  const wares = shop.wares.map((w) =>
    w.id === ware.id && w.stock !== null ? { ...w, stock: w.stock - msg.qty } : w,
  );
  const next = swap(shops, { ...shop, wares });
  const p = { item: ware.name, qty: String(msg.qty), coins: String(cost), shop: shop.name };
  if (msg.to === PARTY_TARGET) {
    const party = loadParty(ctx.db, ctx.advId);
    if (party.coins < cost) throw new ActionError('partyCoinsShort');
    commitTrade(ctx, next, stashInParty(party, -cost, items), new Map());
    return ctx.post(
      partyLog(
        `Gruppe kauft ${p.qty}× ${p.item} für ${p.coins} Münzen (${p.shop}).`,
        'logShopPartyBuy',
        p,
      ),
    );
  }
  const c = memberSheet(ctx, msg.to);
  const paid = cost > 0 ? sheetCoins(c, c, -cost) : c;
  const sheet: Sheet = { values: paid.values, items: items.reduce(stackItem, paid.items) };
  commitTrade(ctx, next, null, new Map([[c.id, sheet]]));
  ctx.post({
    ...partyLog(
      `${c.name} kauft ${p.qty}× ${p.item} für ${p.coins} Münzen (${p.shop}).`,
      'logShopBuy',
      { ...p, name: c.name },
    ),
    about: c.id,
  });
}

/** Angekauftes ins Sortiment: gleiche Ware auffüllen, sonst neue Zeile (solange Platz ist). */
function restock(wares: readonly ShopWare[], item: PartyItem, price: number): ShopWare[] {
  const same = wares.find((w) => sameWare(w, item));
  if (same)
    return wares.map((w) =>
      w === same && w.stock !== null
        ? { ...w, stock: Math.min(PARTY_QTY_MAX, w.stock + item.qty) }
        : w,
    );
  if (wares.length >= SHOP_WARES_MAX) return [...wares];
  const { name, note, stats, qty } = item;
  return [...wares, { id: newId(), name, note, ...statsField(stats), price, stock: qty }];
}

/** Erlös prüfen und den Laden nach dem Ankauf liefern. */
function appraise(
  shops: readonly Shop[],
  shop: Shop,
  item: PartyItem,
  templateId: string | null,
  seen: number,
): { gain: number; shops: Shop[] } {
  const base = basePriceOf(shop, item, templateId);
  const gain = base === null ? 0 : sellTotal(shop, base, item.qty);
  if (base === null || gain <= 0) throw new ActionError('shopNoPrice');
  if (gain !== seen) throw new ActionError('shopPriceChanged');
  return { gain, shops: swap(shops, { ...shop, wares: restock(shop.wares, item, base) }) };
}

/** Spielsystem der Gruppe: bestimmt die Preisliste fürs Gruppeninventar. */
function partySystem(ctx: PartyCtx): string | null {
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND owner_player_id IS NOT NULL')
    .all(ctx.advId) as Record<string, unknown>[];
  return adventureSystem(partyMembers(rows.map(toCharacter)));
}

function sellFromParty(ctx: PartyCtx, msg: SellMessage, itemId: string): void {
  const shops = loadShops(ctx);
  const shop = openShop(shops, msg.id);
  const party = loadParty(ctx.db, ctx.advId);
  const it = party.items.find((x) => x.id === itemId);
  if (!it || it.qty < msg.qty) throw new ActionError('itemGone');
  const sold = { ...it, qty: msg.qty };
  const deal = appraise(shops, shop, sold, partySystem(ctx), msg.total);
  const rest = { ...party, items: takePartyItem(party.items, it.id, msg.qty) };
  commitTrade(ctx, deal.shops, stashInParty(rest, deal.gain, []), new Map());
  const p = { item: it.name, qty: String(msg.qty), coins: String(deal.gain), shop: shop.name };
  ctx.post(
    partyLog(
      `Gruppe verkauft ${p.qty}× ${p.item} für ${p.coins} Münzen (${p.shop}).`,
      'logShopPartySell',
      p,
    ),
  );
}

function sellFromSheet(
  ctx: PartyCtx,
  msg: SellMessage,
  from: Extract<SellMessage['from'], { characterId: string }>,
): void {
  const c: Character = memberSheet(ctx, from.characterId);
  const shops = loadShops(ctx);
  const shop = openShop(shops, msg.id);
  const it = c.items[from.index];
  const asSeen =
    it?.kind === 'item' &&
    it.name === from.name &&
    it.note === from.note &&
    sameStats(itemStats(it), from.stats);
  if (!it || !asSeen || it.qty < msg.qty) throw new ActionError('itemGone');
  const sold = { id: newId(), name: it.name, note: it.note, qty: msg.qty, stats: itemStats(it) };
  const deal = appraise(shops, shop, sold, c.templateId, msg.total);
  const left = { values: c.values, items: takeSheetItem(c.items, from.index, msg.qty) };
  commitTrade(ctx, deal.shops, null, new Map([[c.id, sheetCoins(c, left, deal.gain)]]));
  const p = {
    name: c.name,
    item: it.name,
    qty: String(msg.qty),
    coins: String(deal.gain),
    shop: shop.name,
  };
  ctx.post({
    ...partyLog(
      `${p.name} verkauft ${p.qty}× ${p.item} für ${p.coins} Münzen (${p.shop}).`,
      'logShopSell',
      p,
    ),
    about: c.id,
  });
}

export function handleShop(ctx: PartyCtx, msg: ShopMessage): void {
  if (msg.type === 'shop.buy') return buy(ctx, msg);
  if (msg.type !== 'shop.sell') return edit(ctx, msg);
  return 'partyItemId' in msg.from
    ? sellFromParty(ctx, msg, msg.from.partyItemId)
    : sellFromSheet(ctx, msg, msg.from);
}
