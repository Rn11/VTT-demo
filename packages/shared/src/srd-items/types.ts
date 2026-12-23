type Pair = readonly [string, string];

/** Arten magischer Gegenstände: [deutsch, englisch]. */
export const ITEM_TYPES = {
  armor: ['Magische Rüstung', 'Magic armor'],
  weapon: ['Magische Waffe', 'Magic weapon'],
  wondrous: ['Wundersamer Gegenstand', 'Wondrous item'],
  potion: ['Trank', 'Potion'],
  ring: ['Ring', 'Ring'],
  rod: ['Zepter', 'Rod'],
  staff: ['Stab', 'Staff'],
  wand: ['Zauberstab', 'Wand'],
  scroll: ['Schriftrolle', 'Scroll'],
} as const satisfies Record<string, Pair>;

/** Seltenheit: [deutsch, englisch]. */
export const ITEM_RARITIES = {
  common: ['gewöhnlich', 'common'],
  uncommon: ['ungewöhnlich', 'uncommon'],
  rare: ['selten', 'rare'],
  veryRare: ['sehr selten', 'very rare'],
  legendary: ['legendär', 'legendary'],
  artifact: ['Artefakt', 'artifact'],
  varies: ['Seltenheit variiert', 'rarity varies'],
} as const satisfies Record<string, Pair>;

/**
 * Ein magischer SRD-Gegenstand mit deutschem und englischem Text nebeneinander. Einstimmung, Boni,
 * Rettungswurf, Kosten je Einsatz und tägliches Aufladen liest das Programm aus Kurzinfo + `text`
 * (magic.ts, save.ts, uses.ts, recharge.ts); beide Sprachen müssen dasselbe ergeben
 * (Test srd-items.test.ts).
 */
export interface SrdItemRow {
  key: string;
  name: string;
  nameEn: string;
  type: keyof typeof ITEM_TYPES;
  rarity: keyof typeof ITEM_RARITIES;
  /** Einstimmung nötig; Paar = nur für diese Träger. */
  attune?: true | Pair;
  /** Statt der Art: Waffen- bzw. Rüstungsangabe, aus der Angriff und RK folgen. */
  base?: Pair;
  roll?: string;
  /** Ladungen bzw. Anwendungen. */
  uses?: number;
  text: Pair;
}
