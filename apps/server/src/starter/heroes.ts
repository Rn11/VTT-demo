import {
  buildCharacter,
  buildCharacter2024,
  isPreparable,
  DEFAULT_EDITION,
  preparedLimit,
  prepareSpells,
  type BuiltCharacter,
  type Chargen2024Choice,
  type ChargenChoice,
  type Edition,
} from '@vtt/shared';
import type { StarterTexts } from './texts';

/** Vier fertige Helden der Stufe 1, gebaut wie in der geführten Erstellung (D&D 5e, beide Regelstände). */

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

type Choice2024 = Omit<Chargen2024Choice, 'method' | 'background' | 'backgroundName'>;

const CHOICES_2024: Readonly<Record<HeroKey, Choice2024>> = {
  fighter: {
    ...{ species: 'dwarf', cls: 'fighter', boost: ['str', 'str', 'con'] },
    backgroundSkills: ['survival', 'intimidation'],
    backgroundFeat: { pick: 'savageAttacker' },
    ...{ backgroundPack: 0, pack: 0 },
    scores: CHOICES.fighter.scores,
    skills: ['athletics', 'perception'],
    languages: ['dwarvish', 'giant'],
    style: 'defense',
    masteries: ['greatsword', 'flail', 'javelin'],
    ...{ cantrips: [], spells: [] },
  },
  cleric: {
    ...{ species: 'human', cls: 'cleric', boost: ['wis', 'wis', 'con'] },
    speciesSkill: 'insight',
    speciesFeat: { pick: 'skilled', skills: ['arcana', 'nature', 'perception'] },
    backgroundSkills: ['history', 'persuasion'],
    backgroundFeat: { pick: 'alert' },
    ...{ backgroundPack: 0, pack: 0 },
    scores: CHOICES.cleric.scores,
    skills: ['medicine', 'religion'],
    languages: ['elvish', 'halfling'],
    option: 'thaumaturge',
    masteries: [],
    cantrips: ['guidance', 'light', 'sacred-flame', 'spare-the-dying'],
    spells: CHOICES.cleric.spells,
  },
  rogue: {
    ...{ species: 'halfling', cls: 'rogue', boost: ['dex', 'dex', 'con'] },
    backgroundSkills: ['deception', 'sleightOfHand'],
    backgroundFeat: { pick: 'alert' },
    ...{ backgroundPack: 0, pack: 0 },
    scores: CHOICES.rogue.scores,
    skills: CHOICES.rogue.skills,
    expertise: ['stealth', 'investigation'],
    languages: ['halfling', 'goblin', 'signLanguage'],
    masteries: ['dagger', 'shortbow'],
    ...{ cantrips: [], spells: [] },
  },
  wizard: {
    ...{ species: 'elf', lineage: 'highElf', cls: 'wizard', boost: ['int', 'int', 'con'] },
    speciesSkill: 'perception',
    backgroundSkills: ['history', 'insight'],
    backgroundFeat: { pick: 'skilled', skills: ['nature', 'religion', 'survival'] },
    ...{ backgroundPack: 0, pack: 0 },
    scores: CHOICES.wizard.scores,
    skills: ['arcana', 'investigation'],
    languages: ['elvish', 'draconic'],
    masteries: [],
    cantrips: ['fire-bolt', 'light', 'mage-hand'],
    spells: CHOICES.wizard.spells,
  },
};

const BUILD: Readonly<
  Record<Edition, (key: HeroKey, name: string, lang: 'de' | 'en') => BuiltCharacter>
> = {
  '2014': (key, name, lang) => buildCharacter({ ...CHOICES[key], ...common(name) }, lang),
  '2024': (key, name, lang) => buildCharacter2024({ ...CHOICES_2024[key], ...common(name) }, lang),
};
const common = (backgroundName: string) =>
  ({ method: 'standard', background: 'custom', backgroundName }) as const;

export function buildHero(
  key: HeroKey,
  text: StarterTexts,
  lang: 'de' | 'en',
  edition: Edition = DEFAULT_EDITION,
): BuiltCharacter {
  const built = BUILD[edition](key, text.heroes[key].background, lang);
  const sheet = { templateId: 'dnd5e', ...built };
  const limit = preparedLimit(edition, sheet);
  if (limit === null) return built;
  // Zauber gleich vorbereitet: Der Held soll ohne Umweg spielbar sein.
  const spells = built.items.filter(isPreparable).slice(0, limit);
  return prepareSpells(
    edition,
    sheet,
    spells.map((it) => it.name),
  );
}
