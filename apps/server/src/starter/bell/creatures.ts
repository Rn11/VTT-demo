import type { Data, StarterLang } from '../build';
import type { BellTexts } from './texts';

/** Eigene Gegner des Abenteuers; stehen danach im Kompendium und lassen sich dort ändern. */

type Entry = NonNullable<Data['compendium']>[number];
type Creature = NonNullable<Entry['creature']>;
export const CREATURE_KEYS = ['drowned', 'sexton'] as const;
export type CreatureKey = (typeof CREATURE_KEYS)[number];

/** Zahlen je Gegner; Angriffe in der Reihenfolge der Texte. */
const STATS: Readonly<
  Record<
    CreatureKey,
    Pick<Creature, 'portrait'> & {
      values: Record<string, number>;
      attacks: readonly { skill: number; damage: string }[];
    }
  >
> = {
  drowned: {
    portrait: 'zombie',
    values: {
      ...{ str: 60, con: 70, siz: 60, dex: 35, int: 10, pow: 50 },
      ...{ hp: 13, mp: 10, mov: 6, dodge: 17 },
    },
    attacks: [
      { skill: 40, damage: '1d6' },
      { skill: 30, damage: '1d4' },
    ],
  },
  sexton: {
    portrait: 'npc',
    values: {
      ...{ str: 70, con: 60, siz: 65, dex: 45, int: 60, pow: 35 },
      ...{ hp: 12, mp: 7, san: 12, mov: 7, dodge: 22 },
    },
    attacks: [
      { skill: 45, damage: '1d8+1d4' },
      { skill: 40, damage: '1d3+1d4' },
    ],
  },
};

export function bellCreature(key: CreatureKey, t: BellTexts, lang: StarterLang): Entry {
  const text = t.creatures[key];
  const { portrait, values, attacks } = STATS[key];
  return {
    ...{ id: `creature-${key}`, kind: 'monster', system: 'coc7' },
    ...{ name: text.name, nameEn: lang === 'en' ? text.name : '', meta: text.meta },
    ...{ text: text.body, roll: '', level: null, uses: null, monster: null },
    assetId: `portrait-${key}`,
    creature: {
      ...{ portrait, size: 1 },
      values: { ...values, occupation: text.occupation, backstory: text.notes },
      attacks: attacks.map((a, i) => ({ ...a, ...text.attacks[i]! })),
    },
  };
}
