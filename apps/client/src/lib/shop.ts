import {
  PARTY_TARGET,
  SHOP_CHARGED_MAX,
  SHOP_QTY_MAX,
  adventureSystem,
  basePriceOf,
  builtinEntry,
  coinField,
  hasCharges,
  itemStats,
  localizeEntry,
  presetEntryIds,
  sellTotal,
  sheetCount,
  wareOfEntry,
  type Character,
  type ClientMessage,
  type Edition,
  type PartyItem,
  type PartyStash,
  type Shop,
  type ShopPreset,
  type ShopWare,
  type WareInput,
} from '@vtt/shared';
import { lang, type TextKey } from '../i18n';
import { entryName } from './compendium';

export const PRESET_LABEL: Record<ShopPreset, TextKey> = {
  general: 'shopPresetGeneral',
  weapons: 'shopPresetWeapons',
  martialWeapons: 'shopPresetMartialWeapons',
  armor: 'shopPresetArmor',
  alchemist: 'shopPresetAlchemist',
};

/** Fertiges Sortiment des Regelstands in der Sprache der Oberfläche. */
export const presetWares = (preset: ShopPreset, edition: Edition): WareInput[] =>
  presetEntryIds(preset, edition).flatMap((id) => {
    const e = builtinEntry(id);
    return e ? [{ ...wareOfEntry(localizeEntry(e, lang)), name: entryName(e) }] : [];
  });

/** Höchstzahl je Kauf (0 = ausverkauft). */
export const maxBuy = (w: ShopWare): number =>
  Math.min(w.stock ?? SHOP_QTY_MAX, hasCharges(w.stats) ? SHOP_CHARGED_MAX : SHOP_QTY_MAX);

/** Münzen eines Bogens; null = System ohne Münzfeld. */
export function purseOf(c: Character): number | null {
  const field = coinField(c.templateId);
  return field ? sheetCount(c.values[field]) : null;
}

export interface Sellable {
  key: string;
  item: Pick<PartyItem, 'name' | 'note' | 'qty' | 'stats'>;
  from: Extract<ClientMessage, { type: 'shop.sell' }>['from'];
  /** Erlös für `n` Stück; 0 = nimmt der Händler nicht. */
  gain: (n: number) => number;
}

/** Was ein Charakter bzw. die Gruppe hier verkaufen könnte. */
export function sellables(
  shop: Shop,
  from: Character | typeof PARTY_TARGET,
  party: PartyStash,
  characters: readonly Character[],
): Sellable[] {
  const row = (
    key: string,
    item: Sellable['item'],
    src: Sellable['from'],
    templateId: string | null,
  ): Sellable => {
    const base = basePriceOf(shop, item, templateId);
    return {
      key,
      item,
      from: src,
      gain: (n) => (base === null ? 0 : sellTotal(shop, base, n)),
    };
  };
  if (from === PARTY_TARGET) {
    const system = adventureSystem(characters.filter((c) => c.ownerPlayerId !== null));
    return party.items.map((it) => row(it.id, it, { partyItemId: it.id }, system));
  }
  return from.items.flatMap((it, index) => {
    if (it.kind !== 'item' || it.qty < 1) return [];
    const item = { name: it.name, note: it.note, qty: it.qty, stats: itemStats(it) };
    const src = {
      characterId: from.id,
      index,
      name: item.name,
      note: item.note,
      stats: item.stats,
    };
    return [row(`${index}:${it.name}`, item, src, from.templateId)];
  });
}
