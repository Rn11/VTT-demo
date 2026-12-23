/** Magieschulen: Kürzel → [deutsch, englisch]. */
export const SPELL_SCHOOLS = {
  abj: ['Bannmagie', 'Abjuration'],
  con: ['Beschwörung', 'Conjuration'],
  div: ['Erkenntnismagie', 'Divination'],
  enc: ['Verzauberung', 'Enchantment'],
  evo: ['Hervorrufung', 'Evocation'],
  ill: ['Illusion', 'Illusion'],
  nec: ['Nekromantie', 'Necromancy'],
  tra: ['Verwandlung', 'Transmutation'],
} as const;
export type SpellSchool = keyof typeof SPELL_SCHOOLS;

/**
 * Ein SRD-Zauber mit deutschem und englischem Text nebeneinander. Rettungswurf, Zustand, Dauer,
 * Schadensart und Zauberangriff liest das Programm aus `info` + `text` (save.ts, damage.ts,
 * weapons.ts); beide Sprachen müssen dasselbe ergeben (Test srd-spells.test.ts).
 */
export interface SrdSpellRow {
  key: string;
  name: string;
  nameEn: string;
  level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  school: SpellSchool;
  /** Zeitaufwand, Reichweite, Fläche, Konzentration, Dauer: [deutsch, englisch]. */
  info: readonly [string, string];
  roll?: string;
  /** Würfel je höherem Grad bzw. (Zaubertrick) je Stufe 5/11/17. */
  scale?: string;
  text: readonly [string, string];
}
