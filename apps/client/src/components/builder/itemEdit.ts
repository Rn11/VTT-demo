import type { MouseEvent } from 'react';
import { parseDice } from '@vtt/shared';
import type { LayoutItem } from '@vtt/shared/mapgen';
import type { DungeonForm } from '../../lib/dungeon';

/** Gruppe, auf die Fallen, Beute und Monster zugeschnitten werden. */
export type BuilderParty = Pick<DungeonForm, 'system' | 'level' | 'size'>;

/** Formular zu einem Inhalt des Bauplans. */
export interface ItemEdit<T> {
  item: T;
  party: BuilderParty;
  onChange: (item: T) => void;
}

/** Vor dem Entfernen einer Zeile: Die Tastatur bleibt im Formular, statt die nächste zu treffen. */
export const focusForm = (e: MouseEvent<HTMLElement>): void =>
  e.currentTarget.closest<HTMLElement>('.builder-item')?.focus();

const isDice = (expr: string): boolean => {
  try {
    parseDice(expr);
    return true;
  } catch {
    return false;
  }
};

/** Was der Server beim Speichern ablehnen würde: Begegnung ohne Monster, unlesbarer Schaden. */
export function itemProblem(item: LayoutItem): 'empty' | 'dice' | null {
  if (item.kind === 'encounter' && item.groups.length === 0) return 'empty';
  if (item.kind === 'trap' && item.damage && !isDice(item.damage)) return 'dice';
  return null;
}
