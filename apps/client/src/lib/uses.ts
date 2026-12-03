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
