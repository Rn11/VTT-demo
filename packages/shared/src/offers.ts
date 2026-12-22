import { z } from 'zod';
import type { SheetItem } from './types';
import { PARTY_QTY_MAX } from './party';
import { SHEET_ITEMS_MAX, itemStats, itemStatsSchema, sameStats, statsField } from './sheet-item';

/**
 * Gegenstände weitergeben: aus dem eigenen Bogen an die Gruppe (sofort) oder an einen anderen
 * Charakter (Angebot, Empfänger nimmt an). Bis dahin bleibt der Gegenstand beim Geber; beim
 * Annehmen prüft der Server, ob er noch da ist. Angebote liegen in `adventures.item_offers`.
 */

/** Höchstzahl offener Angebote je Geber. */
export const OFFERS_MAX = 20;

const id = z.string().min(1).max(64);

export const itemOfferSchema = z.object({
  id,
  /** Charaktere, nicht Spieler: Wechselt der Besitzer, wandert das Angebot mit. */
  fromId: id,
  toId: id,
  name: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(PARTY_QTY_MAX),
  note: z.string().max(1000),
  /** Stand beim Anbieten: Geändertes ist nicht mehr das Angebotene. */
  stats: itemStatsSchema.optional(),
});
export type ItemOffer = z.infer<typeof itemOfferSchema>;

export const offerMessages = [
  /** Gegenstand geben: Ziel = Charakter oder `party`. `name` prüft, dass `index` noch stimmt. */
  z.object({
    type: z.literal('item.give'),
    characterId: id,
    index: z
      .number()
      .int()
      .min(0)
      .max(SHEET_ITEMS_MAX - 1),
    name: z.string().max(80),
    qty: z.number().int().min(1).max(PARTY_QTY_MAX),
    to: id,
  }),
  z.object({ type: z.literal('item.accept'), id }),
  /** Ablehnen (Empfänger) oder zurückziehen (Geber). */
  z.object({ type: z.literal('item.decline'), id }),
] as const;

/** Gespeicherte Angebote lesen; Unbrauchbares fällt weg. */
export function normalizeOffers(raw: unknown): ItemOffer[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((o) => {
    const r = itemOfferSchema.safeParse(o);
    return r.success ? [r.data] : [];
  });
}

/** Neues Angebot aus einem Bogeneintrag. */
export const offerOf = (
  it: SheetItem,
  o: Pick<ItemOffer, 'id' | 'fromId' | 'toId' | 'qty'>,
): ItemOffer => ({ ...o, name: it.name, note: it.note, ...statsField(itemStats(it)) });

/** Ladungen dürfen sich ändern, solange das Angebot offen ist. */
const withoutUses = (s: ItemOffer['stats']): ItemOffer['stats'] => {
  const { uses: _uses, ...rest } = s ?? {};
  return rest;
};

/** Stelle des angebotenen Gegenstands im Bogen des Gebers (-1 = nicht mehr da oder zu wenige). */
export function offeredIndex(items: readonly SheetItem[], o: ItemOffer): number {
  return items.findIndex(
    (it) =>
      it.kind === 'item' &&
      it.name === o.name &&
      it.note === o.note &&
      it.qty >= o.qty &&
      sameStats(withoutUses(itemStats(it)), withoutUses(o.stats)),
  );
}

/** Stückzahl aus einem Eintrag nehmen; bei 0 fällt er weg. */
export function takeSheetItem(
  items: readonly SheetItem[],
  index: number,
  qty: number,
): SheetItem[] {
  return items.flatMap((it, i) => {
    if (i !== index) return [it];
    return it.qty > qty ? [{ ...it, qty: it.qty - qty }] : [];
  });
}

/** Angebote für einen Spieler: nur als Geber oder Empfänger. */
export function offersFor(
  offers: readonly ItemOffer[],
  playerId: string,
  ownerOf: (characterId: string) => string | null,
): ItemOffer[] {
  return offers.filter((o) => ownerOf(o.fromId) === playerId || ownerOf(o.toId) === playerId);
}
