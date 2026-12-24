import type { Portrait } from '../compendium';
import type { DamageType } from '../damage';
import type { Text2 } from '../srd-monsters/types';

/** Merkmal: Name und Text, jeweils deutsch und englisch. */
export type Trait2024 = readonly [nameDe: string, nameEn: string, de: string, en: string];

/** Aktion: wie ein Merkmal, dazu Angriffsbonus (null = kein Angriffswurf) und Schadenswurf. */
export type Action2024 = readonly [
  nameDe: string,
  nameEn: string,
  de: string,
  en: string,
  hit: number | null,
  damage: string,
];

/**
 * Ein Monster des SRD 5.2.1, Texte beider Sprachen nach den amtlichen Fassungen. Wo sich deutsche und
 * englische Zahlen widersprechen, gelten die englischen.
 */
export interface Monster2024Row {
  /** Gleicher Schlüssel wie im SRD 5.1, auch wenn das Monster heute anders heißt. */
  key: string;
  name: Text2;
  /** Frühere Namen ohne Gegenstück am selben Schlüssel, nur für die Suche. */
  aliases?: readonly string[];
  text: Text2;
  type: Text2;
  alignment: Text2;
  ac: number;
  hp: number;
  hitDice: string;
  /** Meter. */
  speed: number;
  speedNote?: Text2;
  abilities: [number, number, number, number, number, number];
  cr: string;
  /** Rettungswürfe, Fertigkeiten, Übungsbonus; Initiative nur, wenn sie vom Attribut abweicht. */
  bonuses: Record<string, number>;
  senses?: Text2;
  languages?: Text2;
  portrait: Portrait;
  resist?: DamageType[];
  immune?: DamageType[];
  vulnerable?: DamageType[];
  traits?: readonly Trait2024[];
  actions?: readonly Action2024[];
}
