import type { RuleBooks } from './types';
import { DND5E } from './dnd5e';
import { MORK_BORG, SHADOWDARK } from './oldschool';
import { COC7, DELTA_GREEN } from './percentile';

/** Texte der Regelhilfe je System, deutsch und englisch (Aufbereitung: `lib/rules.ts`). */
export const RULE_BOOKS: RuleBooks = {
  dnd5e: DND5E,
  coc7: COC7,
  deltagreen: DELTA_GREEN,
  shadowdark: SHADOWDARK,
  morkborg: MORK_BORG,
};
export { RULE_GROUPS, type RuleGroup } from './types';
