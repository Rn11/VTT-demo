import { z } from 'zod';
import type { CompendiumEntry } from './compendium';
import { entryToSheetItem, fold } from './compendium';
import { srdKeyOf, srdKindOf } from './compendium-edition';
import { BUILTIN_ENTRIES, srdEntry } from './compendium-i18n';
import { DEFAULT_EDITION, type Edition } from './edition';
import {
  PARTY_ITEM_NAME_MAX,
  PARTY_ITEM_NOTE_MAX,
  PARTY_QTY_MAX,
  PARTY_COINS_MAX,
  type PartyItem,
} from './party';
import { publicGoods } from './unidentified';
import { SHEET_ITEMS_MAX, itemStats, itemStatsSchema, sameStats, statsField } from './sheet-item';

/**
 * Händler (Foundry Item Piles): Läden mit Sortiment, Bestand und Preisen je Abenteuer
 * (`adventures.shops`). Die SL öffnet einen Laden für die Gruppe; Spieler kaufen und verkaufen,
 * der Server bucht Münzen und Inventar. Geschlossene Läden kennen Spieler nicht.
 */

export const SHOPS_MAX = 30;
export const SHOP_WARES_MAX = 100;
/** Neue Waren je Nachricht: muss samt Notizen in eine Nachricht passen. */
export const SHOP_ADD_MAX = 25;
export const SHOP_NAME_MAX = 60;
export const SHOP_PRICE_MAX = 1_000_000;
export const SHOP_PCT_MAX = 1000;
/** Höchstmenge je Kauf bzw. Verkauf. */
export const SHOP_QTY_MAX = 999;
/** Gegenstände mit Ladungen stapeln nicht: jeder wird eine eigene Zeile. */
export const SHOP_CHARGED_MAX = 20;
export const SHOP_BUY_PCT = 100;
export const SHOP_SELL_PCT = 50;

/** Angebotene Ware; `price` = Grundpreis je Stück in Münzen, auch Bruchteile (Fackel 0,01). */
export interface ShopWare extends Omit<PartyItem, 'qty'> {
  /** null = unverkäuflich, bis die SL einen Preis setzt. */
  price: number | null;
  /** null = unbegrenzt; 0 = ausverkauft (der Händler kauft es trotzdem an). */
  stock: number | null;
}

export interface Shop {
  id: string;
  name: string;
  /** Offen = Spieler sehen den Laden und handeln. */
  open: boolean;
  /** Verkaufspreis des Händlers in % des Grundpreises (120 = Aufschlag, 80 = Rabatt). */
  buyPct: number;
  /** Ankaufspreis in % des Grundpreises; 0 = kauft nichts an. */
  sellPct: number;
  wares: ShopWare[];
}

const id = z.string().min(1).max(64);
const shopName = z.string().trim().min(1).max(SHOP_NAME_MAX);
const pct = z.number().int().min(0).max(SHOP_PCT_MAX);
const price = z
  .number()
  .min(0)
  .max(SHOP_PRICE_MAX)
  .transform((n) => Math.round(n * 100) / 100)
  .nullable();
const stock = z.number().int().min(0).max(PARTY_QTY_MAX).nullable();
const qty = z.number().int().min(1).max(SHOP_QTY_MAX);
/** Gesehener Gesamtpreis: hat die SL ihn inzwischen geändert, lehnt der Server ab. */
const total = z.number().int().min(0);

export const wareSchema = z.object({
  name: z.string().trim().min(1).max(PARTY_ITEM_NAME_MAX),
  note: z.string().trim().max(PARTY_ITEM_NOTE_MAX),
  stats: itemStatsSchema.optional(),
  price,
  stock,
});
export type WareInput = z.infer<typeof wareSchema>;

export const shopSchema = z.object({
  id,
  name: shopName,
  open: z.boolean(),
  buyPct: pct,
  sellPct: pct,
  wares: z.array(wareSchema.extend({ id })).max(SHOP_WARES_MAX),
});

export const shopMessages = [
  z.object({
    type: z.literal('shop.create'),
    name: shopName,
    wares: z.array(wareSchema).max(SHOP_ADD_MAX),
  }),
  z.object({
    type: z.literal('shop.set'),
    id,
    name: shopName.optional(),
    open: z.boolean().optional(),
    buyPct: pct.optional(),
    sellPct: pct.optional(),
  }),
  z.object({ type: z.literal('shop.remove'), id }),
  z.object({
    type: z.literal('shop.ware.add'),
    id,
    wares: z.array(wareSchema).min(1).max(SHOP_ADD_MAX),
  }),
  /** Nur geänderte Felder: So überschreibt die SL keinen Bestand, der gerade verkauft wird. */
  z.object({
    type: z.literal('shop.ware.set'),
    id,
    wareId: id,
    price: price.optional(),
    stock: stock.optional(),
  }),
  z.object({ type: z.literal('shop.ware.remove'), id, wareId: id }),
  /** Kaufen für einen Charakter (Spieler nur eigene) oder aus der Kasse für die Gruppe (`party`). */
  z.object({ type: z.literal('shop.buy'), id, wareId: id, qty, to: id, total }),
  /** Verkaufen aus dem Bogen bzw. dem Gruppeninventar; das Geld geht dorthin zurück. */
  z.object({
    type: z.literal('shop.sell'),
    id,
    from: z.union([
      z.object({
        characterId: id,
        index: z
          .number()
          .int()
          .min(0)
          .max(SHEET_ITEMS_MAX - 1),
        /** Gesehener Gegenstand: Gleichnamiges mit anderen Werten geht nicht versehentlich weg. */
        name: z.string().max(80),
        note: z.string().max(1000),
        stats: itemStatsSchema,
      }),
      z.object({ partyItemId: id }),
    ]),
    qty,
    total,
  }),
] as const;

/** Gespeicherte Läden lesen; Unbrauchbares fällt weg. */
export function normalizeShops(raw: unknown): Shop[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((s) => {
      const r = shopSchema.safeParse(s);
      return r.success ? [r.data] : [];
    })
    .slice(0, SHOPS_MAX);
}

/** Spieler kennen nur offene Läden und von Unerkanntem nur den Decknamen. */
export const playerShops = (shops: readonly Shop[]): Shop[] =>
  shops.filter((s) => s.open).map((s) => ({ ...s, wares: s.wares.map(publicGoods) }));

/** Grundpreis × Anzahl × Prozent in Zehntausendstel Münzen (ganzzahlig, ohne Rundungsfehler). */
const raw = (price: number, percent: number, n: number): number =>
  Math.round(price * 100) * percent * n;

/** Preis für `n` Stück beim Kaufen, auf ganze Münzen aufgerundet (null = unverkäuflich). */
export const buyTotal = (
  shop: Pick<Shop, 'buyPct'>,
  ware: Pick<ShopWare, 'price'>,
  n: number,
): number | null =>
  ware.price === null ? null : Math.ceil(raw(ware.price, shop.buyPct, n) / 10_000);

/** Erlös für `n` Stück, abgerundet. Nie über dem Kaufpreis: sonst wäre der Laden eine Geldquelle. */
export const sellTotal = (
  shop: Pick<Shop, 'buyPct' | 'sellPct'>,
  basePrice: number,
  n: number,
): number =>
  Math.min(
    PARTY_COINS_MAX,
    Math.floor(raw(basePrice, Math.min(shop.sellPct, shop.buyPct), n) / 10_000),
  );

type Sellable = Pick<PartyItem, 'name' | 'note' | 'stats'>;

/** Dieselbe Ware (Name, Notiz, Werte): Verkauftes füllt deren Bestand auf. */
export const sameWare = (a: Sellable, b: Sellable): boolean =>
  fold(a.name) === fold(b.name) && a.note === b.note && sameStats(a.stats, b.stats);

/** Angebrochenes (Ladungen verbraucht) nimmt kein Händler. */
const isUsedUp = (stats: PartyItem['stats']): boolean =>
  typeof stats?.usesMax === 'number' && (stats.uses ?? 0) < stats.usesMax;

/**
 * Grundpreis für den Ankauf: aus dem Sortiment, sonst aus der SRD-Preisliste (nur `dnd5e`).
 * Magie zählt mit, damit ein magisches Schwert nicht zum Preis eines einfachen weggeht.
 * null = der Händler kennt keinen Preis.
 */
export function basePriceOf(
  shop: Pick<Shop, 'wares'>,
  item: Sellable,
  templateId: string | null,
): number | null {
  if (isUsedUp(item.stats)) return null;
  // Unerkanntes kennt der Händler nur, wenn er genau dieses Stück führt.
  const magic = ({ stats }: Sellable) => ({
    ...(stats?.magic ? { magic: stats.magic } : {}),
    ...(stats?.secret ? { secret: stats.secret } : {}),
  });
  const known = shop.wares.filter(
    (w) => fold(w.name) === fold(item.name) && sameStats(magic(w), magic(item)),
  );
  if (known.length > 0)
    return (
      (known.find((w) => sameWare(w, item)) ?? known.find((w) => w.price !== null))?.price ?? null
    );
  return templateId === 'dnd5e' && !item.stats?.magic && !item.stats?.secret
    ? srdPriceByName(item.name)
    : null;
}

/** Preise aus dem SRD 5.1 in Goldmünzen (CC BY 4.0). Magisches hat dort keinen Preis. */
const SRD_PRICES: Readonly<Record<string, number>> = {
  dagger: 2,
  club: 0.1,
  quarterstaff: 0.2,
  mace: 5,
  spear: 1,
  shortbow: 25,
  'light-crossbow': 25,
  shortsword: 10,
  longsword: 15,
  rapier: 25,
  battleaxe: 10,
  warhammer: 15,
  greataxe: 30,
  greatsword: 50,
  greatclub: 0.2,
  'light-hammer': 2,
  sickle: 1,
  sling: 0.1,
  flail: 10,
  maul: 10,
  morningstar: 15,
  trident: 5,
  'war-pick': 5,
  blowgun: 10,
  'hand-crossbow': 75,
  musket: 500,
  pistol: 250,
  whip: 2,
  glaive: 20,
  halberd: 20,
  pike: 5,
  lance: 10,
  longbow: 50,
  'heavy-crossbow': 50,
  handaxe: 5,
  javelin: 0.5,
  dart: 0.05,
  scimitar: 25,
  padded: 5,
  leather: 10,
  'studded-leather': 45,
  hide: 10,
  'chain-shirt': 50,
  'scale-mail': 50,
  breastplate: 400,
  'half-plate': 750,
  'ring-mail': 30,
  'chain-mail': 75,
  splint: 200,
  plate: 1500,
  shield: 10,
  torch: 0.01,
  candle: 0.01,
  lantern: 5,
  oil: 0.1,
  rope: 1,
  rations: 0.5,
  'thieves-tools': 25,
  'healers-kit': 5,
  'potion-healing': 50,
};

/** Listenpreis eines Kompendium-Eintrags (null = keiner bekannt). */
export const entryPrice = (e: Pick<CompendiumEntry, 'id'>): number | null =>
  (srdKindOf(e.id) === 'i' ? SRD_PRICES[srdKeyOf(e.id)] : undefined) ?? null;

const priceByName = new Map(
  BUILTIN_ENTRIES.flatMap((e): [string, number][] => {
    const p = entryPrice(e);
    return p === null ? [] : [e.name, e.nameEn].filter(Boolean).map((n) => [fold(n), p]);
  }),
);
const srdPriceByName = (name: string): number | null => priceByName.get(fold(name)) ?? null;

/** Kompendium-Eintrag als Ware mit Listenpreis und unbegrenztem Bestand. */
export function wareOfEntry(e: CompendiumEntry): WareInput {
  const it = entryToSheetItem(e);
  return {
    name: it.name.trim(),
    note: it.note.trim(),
    ...statsField(itemStats(it)),
    price: entryPrice(e),
    stock: null,
  };
}

/** Fertige Sortimente (D&D 5e) aus Kompendium-Einträgen. */
export const SHOP_PRESETS = {
  general: ['torch', 'candle', 'lantern', 'oil', 'rope', 'rations', 'healers-kit', 'thieves-tools'],
  weapons: [
    ...['dagger', 'club', 'quarterstaff', 'mace', 'spear', 'handaxe', 'javelin', 'dart'],
    ...['greatclub', 'light-hammer', 'sickle', 'sling', 'shortbow', 'light-crossbow'],
  ],
  martialWeapons: [
    ...['shortsword', 'longsword', 'rapier', 'scimitar', 'battleaxe', 'warhammer', 'greataxe'],
    ...['greatsword', 'whip', 'glaive', 'halberd', 'pike', 'lance', 'flail', 'maul'],
    ...['morningstar', 'trident', 'war-pick', 'longbow', 'heavy-crossbow', 'hand-crossbow'],
    ...['blowgun', 'musket', 'pistol'],
  ],
  armor: [
    ...['padded', 'leather', 'studded-leather', 'hide', 'chain-shirt', 'scale-mail'],
    ...['breastplate', 'half-plate', 'ring-mail', 'chain-mail', 'splint', 'plate', 'shield'],
  ],
  alchemist: ['potion-healing', 'healers-kit', 'oil'],
} as const satisfies Record<string, readonly string[]>;
export type ShopPreset = keyof typeof SHOP_PRESETS;

/** Kompendium-IDs eines fertigen Sortiments im Regelstand; was es dort nicht gibt, fehlt. */
export const presetEntryIds = (preset: ShopPreset, edition: Edition = DEFAULT_EDITION): string[] =>
  SHOP_PRESETS[preset].flatMap((x) => srdEntry('i', x, edition)?.id ?? []);
