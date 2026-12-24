import type { SpellSchool, SrdSpellRow } from '../srd-spells/types';

/**
 * Was sich an einem Zauber mit dem SRD 5.2.1 ändert; fehlende Felder gelten wie im SRD 5.1.
 * `roll`/`scale` leer = gibt es nicht mehr.
 */
export interface SrdSpellPatch extends Partial<
  Pick<SrdSpellRow, 'info' | 'roll' | 'scale' | 'text'>
> {
  key: string;
  school?: SpellSchool;
}
