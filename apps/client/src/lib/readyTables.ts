import { findTable, missingTables } from '@vtt/shared';
import type { ReadyTable } from '../i18n/tables';

/** Tabelle samt allen Bausteinen, auf die sie verweist (jede einmal, sie selbst zuerst). */
export function withParts(table: ReadyTable, all: readonly ReadyTable[]): ReadyTable[] {
  const found = new Map([[table.id, table]]);
  // Die Map wächst beim Durchlaufen: neu gefundene Bausteine kommen ebenfalls dran.
  for (const next of found.values())
    for (const name of missingTables(next.rows, [])) {
      const part = findTable(all, name);
      if (part) found.set(part.id, part);
    }
  return [...found.values()];
}

/** Was dafür noch fehlt: Vorhandene Tabellen gleichen Namens bleiben, wie die SL sie hat. */
export const partsToAdd = (
  table: ReadyTable,
  all: readonly ReadyTable[],
  existing: readonly { name: string }[],
): ReadyTable[] => withParts(table, all).filter((x) => !findTable(existing, x.name));
