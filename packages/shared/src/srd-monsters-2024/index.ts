import { MONSTERS_A } from './a';
import { MONSTERS_ADULT } from './adult';
import { MONSTERS_ANCIENT } from './ancient';
import { MONSTERS_B } from './b';
import { MONSTERS_C } from './c';
import { MONSTERS_D } from './d';
import { MONSTERS_E_F } from './e-f';
import { MONSTERS_G } from './g';
import { MONSTERS_GIANT } from './giant';
import { MONSTERS_H_K } from './h-k';
import { MONSTERS_L_O } from './l-o';
import { MONSTERS_P_R } from './p-r';
import { MONSTERS_S } from './s';
import { MONSTERS_T_V } from './t-v';
import { MONSTERS_W_Z } from './w-z';
import type { Monster2024Row } from './types';

export { monster2024 } from './render';

/** Alle Monster des SRD 5.2.1. */
export const MONSTER_ROWS_2024: readonly Monster2024Row[] = [
  ...MONSTERS_A,
  ...MONSTERS_ADULT,
  ...MONSTERS_ANCIENT,
  ...MONSTERS_B,
  ...MONSTERS_C,
  ...MONSTERS_D,
  ...MONSTERS_E_F,
  ...MONSTERS_G,
  ...MONSTERS_GIANT,
  ...MONSTERS_H_K,
  ...MONSTERS_L_O,
  ...MONSTERS_P_R,
  ...MONSTERS_S,
  ...MONSTERS_T_V,
  ...MONSTERS_W_Z,
];
