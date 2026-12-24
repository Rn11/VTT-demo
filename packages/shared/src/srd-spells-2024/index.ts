import { NEW_SPELLS } from './new-spells';
import { SPELL_PATCHES_0_1 } from './patches-0-1';
import { SPELL_PATCHES_2_3 } from './patches-2-3';
import { SPELL_PATCHES_4_5 } from './patches-4-5';
import { SPELL_PATCHES_6_9 } from './patches-6-9';
import type { SrdSpellPatch } from './types';

export { NEW_SPELLS } from './new-spells';
export type { SrdSpellPatch } from './types';

/** Alle Zauber, deren Regeltext sich mit dem SRD 5.2.1 ändert. */
export const SPELL_PATCHES: readonly SrdSpellPatch[] = [
  ...SPELL_PATCHES_0_1,
  ...SPELL_PATCHES_2_3,
  ...SPELL_PATCHES_4_5,
  ...SPELL_PATCHES_6_9,
];

/** Zauber des SRD 5.1, die im SRD 5.2.1 fehlen: Wirrnis und Strahlendes Niederstrecken ersetzen sie. */
const REMOVED = ['branding-smite', 'feeblemind'];

/** Schlüssel der Zauber, deren Fassung aus dem SRD 5.1 nur für den Regelstand 2014 gilt. */
export const SPELLS_ONLY_2014: ReadonlySet<string> = new Set([
  ...SPELL_PATCHES.map((p) => p.key),
  ...REMOVED,
]);

/** Schlüssel neuer Zauber: nur für den Regelstand 2024. */
export const SPELLS_ONLY_2024: ReadonlySet<string> = new Set(NEW_SPELLS.map((s) => s.key));
