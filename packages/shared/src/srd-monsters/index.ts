import { MONSTERS_CR_0 } from './cr-0';
import { MONSTERS_CR_LOW } from './cr-low';
import { MONSTERS_CR_HALF_1 } from './cr-half-1';
import { MONSTERS_CR_2 } from './cr-2';
import { MONSTERS_CR_3_4 } from './cr-3-4';
import { MONSTERS_CR_5_6 } from './cr-5-6';
import { MONSTERS_CR_7_10 } from './cr-7-10';
import { MONSTERS_CR_HIGH } from './cr-high';
import type { SrdMonsterRow } from './types';

export { monsterFromRow, monsterEnFromRow } from './render';
export type { SrdMonsterRow } from './types';

/** Alle Monster dieser Dateien (die ersten 38 stehen noch in srd.ts). */
export const SRD_MONSTER_ROWS: readonly SrdMonsterRow[] = [
  ...MONSTERS_CR_0,
  ...MONSTERS_CR_LOW,
  ...MONSTERS_CR_HALF_1,
  ...MONSTERS_CR_2,
  ...MONSTERS_CR_3_4,
  ...MONSTERS_CR_5_6,
  ...MONSTERS_CR_7_10,
  ...MONSTERS_CR_HIGH,
];
