import { CHANGED_ITEMS_A_L } from './changed-a-l';
import { CHANGED_ITEMS_M_Z } from './changed-m-z';
import { NEW_ITEMS } from './new-items';
import { WEAPONS_2024 } from './weapons';
import type { SrdItemRow } from '../srd-items/types';

export { WEAPONS_2024 } from './weapons';

/** Magische Gegenstände des SRD 5.2.1, die neu sind oder anders wirken; die übrigen gelten weiter. */
export const ITEM_ROWS_2024: readonly SrdItemRow[] = [
  ...CHANGED_ITEMS_A_L,
  ...CHANGED_ITEMS_M_Z,
  ...NEW_ITEMS,
];

/** Schlüssel mit eigener Fassung für 2024: Ihr Eintrag aus dem SRD 5.1 gilt nur für 2014. */
export const ITEM_KEYS_2024: ReadonlySet<string> = new Set(
  [...ITEM_ROWS_2024, ...WEAPONS_2024].map((r) => r.key),
);
