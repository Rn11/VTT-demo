import type { RuleBook, RuleBooks } from './types';
import type { CompendiumSystem, Edition } from '@vtt/shared';
import { DND5E } from './dnd5e';
import { DND5E_2024 } from './dnd5e-2024';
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

/** Regelbuch eines Systems; nur D&D 5e kennt mehrere Regelstände. */
export const ruleBook = (system: CompendiumSystem, edition: Edition): RuleBook =>
  system === 'dnd5e' && edition === '2024' ? DND5E_2024 : RULE_BOOKS[system];

export { RULE_GROUPS, type RuleGroup } from './types';
