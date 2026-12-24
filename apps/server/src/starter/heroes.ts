import {
  buildCharacter,
  isPreparable,
  DEFAULT_EDITION,
  preparedLimit,
  prepareSpells,
  type BuiltCharacter,
  type ChargenChoice,
} from '@vtt/shared';
import type { StarterTexts } from './texts';

/** Vier fertige Helden der Stufe 1, gebaut wie in der geführten Erstellung (D&D 5e, SRD 5.1). */

export const HERO_KEYS = ['fighter', 'cleric', 'rogue', 'wizard'] as const;
export type HeroKey = (typeof HERO_KEYS)[number];

type Choice = Omit<ChargenChoice, 'method' | 'background' | 'backgroundName'>;

const CHOICES: Readonly<Record<HeroKey, Choice>> = {
  fighter: {
    species: 'hillDwarf',
    cls: 'fighter',
    backgroundSkills: ['survival', 'intimidation'],
    scores: { str: 15, dex: 12, con: 14, int: 8, wis: 13, cha: 10 },
    skills: ['athletics', 'perception'],
    pack: 0,
    cantrips: [],
    spells: [],
  },
  cleric: {
    species: 'human',
    cls: 'cleric',
    backgroundSkills: ['history', 'persuasion'],
    scores: { str: 14, dex: 10, con: 13, int: 8, wis: 15, cha: 12 },
    skills: ['medicine', 'religion'],
    pack: 0,
    cantrips: ['light', 'sacred-flame', 'spare-the-dying'],
    spells: ['bless', 'cure-wounds', 'healing-word', 'guiding-bolt'],
  },
  rogue: {
    species: 'lightfootHalfling',
    cls: 'rogue',
    backgroundSkills: ['deception', 'sleightOfHand'],
    scores: { str: 8, dex: 15, con: 14, int: 12, wis: 13, cha: 10 },
    skills: ['acrobatics', 'investigation', 'perception', 'stealth'],
    expertise: ['stealth', 'investigation'],
    pack: 0,
    cantrips: [],
    spells: [],
  },
  wizard: {
    species: 'highElf',
    speciesCantrip: 'mage-hand',
    cls: 'wizard',
    backgroundSkills: ['history', 'insight'],
    scores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
    skills: ['arcana', 'investigation'],
    pack: 0,
    cantrips: ['fire-bolt', 'light', 'ray-of-frost'],
    spells: ['mage-armor', 'magic-missile', 'shield', 'sleep', 'detect-magic', 'thunderwave'],
  },
};

export function buildHero(key: HeroKey, text: StarterTexts, lang: 'de' | 'en'): BuiltCharacter {
  const built = buildCharacter(
    {
      ...CHOICES[key],
      method: 'standard',
      background: 'custom',
      backgroundName: text.heroes[key].background,
    },
    lang,
  );
  const sheet = { templateId: 'dnd5e', ...built };
  const limit = preparedLimit(DEFAULT_EDITION, sheet);
  if (limit === null) return built;
  // Zauber gleich vorbereitet: Der Held soll ohne Umweg spielbar sein.
  const spells = built.items.filter(isPreparable).slice(0, limit);
  return prepareSpells(
    DEFAULT_EDITION,
    sheet,
    spells.map((it) => it.name),
  );
}
