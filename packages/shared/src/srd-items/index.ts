import { ITEMS_ARMOR_WEAPONS } from './armor-weapons';
import { ITEMS_POTIONS_RINGS } from './potions-rings';
import { ITEMS_RODS_STAVES_WANDS } from './rods-staves-wands';
import { ITEMS_SCROLLS } from './scrolls';
import { ITEM_RARITIES, ITEM_TYPES, type SrdItemRow } from './types';
import { ITEMS_WONDROUS_A_H } from './wondrous-a-h';
import { ITEMS_WONDROUS_I_Z } from './wondrous-i-z';

export { ITEM_RARITIES, type SpellRow, type SrdItemRow } from './types';
export { SCROLL_RANKS, scrollFacts } from './scrolls';

/** Magische Gegenstände zusätzlich zu den in srd.ts/srd-en.ts gepflegten; zusammen alle des SRD 5.1. */
export const SRD_ITEM_ROWS: readonly SrdItemRow[] = [
  ...ITEMS_ARMOR_WEAPONS,
  ...ITEMS_WONDROUS_A_H,
  ...ITEMS_WONDROUS_I_Z,
  ...ITEMS_POTIONS_RINGS,
  ...ITEMS_RODS_STAVES_WANDS,
  ...ITEMS_SCROLLS,
];

const WORDS = [
  { attune: 'Einstimmung', by: 'Einstimmung: ', charges: 'Ladungen' },
  { attune: 'attunement', by: 'attunement ', charges: 'charges' },
] as const;

/** Kurzinfo („Ring · selten (Einstimmung) · 3 Ladungen“); `lang` 0 = deutsch, 1 = englisch. */
export function itemMeta(r: SrdItemRow, lang: 0 | 1): string {
  const w = WORDS[lang];
  const attune = !r.attune ? '' : ` (${r.attune === true ? w.attune : w.by + r.attune[lang]})`;
  const charges = r.uses !== undefined && r.uses > 1 ? ` · ${r.uses} ${w.charges}` : '';
  return `${(r.base ?? ITEM_TYPES[r.type])[lang]} · ${ITEM_RARITIES[r.rarity][lang]}${attune}${charges}`;
}
