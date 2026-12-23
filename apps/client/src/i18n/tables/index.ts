import type { Lang } from '../index';
import { TABLES_DE } from './de';
import { TABLES_EN } from './en';
import type { ReadyTable } from './types';

/** Mitgelieferte Zufallstabellen, selbst geschrieben (Aufbereitung: `lib/readyTables.ts`). */
export const READY_TABLES: Record<Lang, readonly ReadyTable[]> = { de: TABLES_DE, en: TABLES_EN };
export { NPC_TABLE_ID, READY_GROUPS, type ReadyGroup, type ReadyTable } from './types';
