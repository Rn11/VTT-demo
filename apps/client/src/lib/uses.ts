import { freeSlots, itemUse, type Character, type ItemUse, type SheetItem } from '@vtt/shared';
import { t } from '../i18n';

/** Verbrauch eines Wurfs aus dem Bogen; Zauber nehmen den niedrigsten freien Platz. */
export function sheetUse(c: Character, it: SheetItem): ItemUse | undefined {
  const use = itemUse(c, it);
  if (!use?.slot) return use ?? undefined;
  const free = freeSlots(c.values, use.slot)[0];
  return free ? { ...use, slot: free.level } : use;
}

/** Wurfname mit gewähltem Zauberplatz-Grad. */
export const slotLabel = (name: string, slot?: number): string =>
  slot ? `${name} (${t('slotLevel', { level: slot })})` : name;

/** Kosten in Ladungen, z. B. „3 Ladungen“. */
export const chargeText = (n: number): string =>
  n === 0 ? t('chargesFree') : t(n === 1 ? 'chargesOne' : 'chargesMany', { n });

/** Warum ein Zauber nicht geht: kein Platz frei bzw. (Gegenstand) keine Ladung mehr. */
export const emptyHint = (use: ItemUse | undefined): string =>
  t(use?.slot && !use.spell ? 'noSlotLeft' : 'useEmpty');
