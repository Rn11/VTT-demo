import type { ITEM_RARITIES, SrdItemRow } from './types';

/** Zauberschriftrollen (SRD 5.1, CC BY 4.0; Nennung siehe srd.ts). */
export interface ScrollRank {
  rarity: keyof typeof ITEM_RARITIES;
  dc: number;
  attack: number;
}

/** Seltenheit, Rettungswurf-SG und Zauberangriff je Zaubergrad 0–9. */
export const SCROLL_RANKS: readonly ScrollRank[] = [
  { rarity: 'common', dc: 13, attack: 5 },
  { rarity: 'common', dc: 13, attack: 5 },
  { rarity: 'uncommon', dc: 13, attack: 5 },
  { rarity: 'uncommon', dc: 15, attack: 7 },
  { rarity: 'rare', dc: 15, attack: 7 },
  { rarity: 'rare', dc: 17, attack: 9 },
  { rarity: 'veryRare', dc: 17, attack: 9 },
  { rarity: 'veryRare', dc: 18, attack: 10 },
  { rarity: 'veryRare', dc: 18, attack: 10 },
  { rarity: 'legendary', dc: 19, attack: 11 },
];

/** Feste Werte einer Schriftrolle als Text: [deutsch, englisch]. */
export const scrollFacts = (r: ScrollRank): readonly [string, string] => [
  `SG ${r.dc}, Zauberangriff +${r.attack}.`,
  `DC ${r.dc}, spell attack +${r.attack}.`,
];

const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

const scrollRow = (rank: ScrollRank, level: number): SrdItemRow => {
  const [de, en] = scrollFacts(rank);
  return {
    key: `spell-scroll-${level}`,
    name: level ? `Zauberschriftrolle (Grad ${level})` : 'Zauberschriftrolle (Zaubertrick)',
    nameEn: level ? `Spell Scroll (${ORDINALS[level]} Level)` : 'Spell Scroll (Cantrip)',
    type: 'scroll',
    rarity: rank.rarity,
    text: [
      `${de} Wer den Zauber auf seiner Klassenliste hat, wirkt ihn ohne Materialkomponenten; ist der Grad zu hoch, Probe auf das Zauberattribut gegen 10 + Zaubergrad. Danach zerfällt die Rolle.`,
      `${en} Anyone with the spell on their class list casts it without material components; if the level is too high, make a spellcasting ability check against 10 + the spell's level. The scroll then crumbles.`,
    ],
  };
};

export const ITEMS_SCROLLS: readonly SrdItemRow[] = SCROLL_RANKS.map(scrollRow);
