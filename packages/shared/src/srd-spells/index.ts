import { SPELLS_GRADE_0_1 } from './grade-0-1';
import { SPELLS_GRADE_2 } from './grade-2';
import { SPELLS_GRADE_3 } from './grade-3';
import { SPELLS_GRADE_4 } from './grade-4';
import { SPELLS_GRADE_5 } from './grade-5';
import { SPELL_SCHOOLS, type SrdSpellRow } from './types';

export { SPELL_SCHOOLS, type SpellSchool, type SrdSpellRow } from './types';

/** Zauber zusätzlich zu den in srd.ts/srd-en.ts gepflegten; zusammen alle SRD-Zauber Grad 0–5. */
export const SRD_SPELL_ROWS: readonly SrdSpellRow[] = [
  ...SPELLS_GRADE_0_1,
  ...SPELLS_GRADE_2,
  ...SPELLS_GRADE_3,
  ...SPELLS_GRADE_4,
  ...SPELLS_GRADE_5,
];

const LEVEL_EN = ['Cantrip', '1st level', '2nd level', '3rd level', '4th level', '5th level'];

/** Englische Kurzinfo eines Zaubers („2nd level · Evocation · 90 ft“). */
export const spellMetaEn = (r: SrdSpellRow): string =>
  `${LEVEL_EN[r.level]} · ${SPELL_SCHOOLS[r.school][1]} · ${r.info[1]}`;
