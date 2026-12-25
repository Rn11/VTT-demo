import type { Name } from './levelup-data';

/** Kampfstile (D&D 5e, SRD) ohne Regeln: eigene Datei, damit Talente und Schemata sie nutzen können. */
export const FIGHTING_STYLES = [
  'archery',
  'defense',
  'dueling',
  'greatWeapon',
  'protection',
  'twoWeapon',
] as const;
export type FightingStyle = (typeof FIGHTING_STYLES)[number];

export const STYLE_NAMES: Readonly<Record<FightingStyle, Name>> = {
  archery: ['Bogenschießen', 'Archery'],
  defense: ['Verteidigung', 'Defense'],
  dueling: ['Duellieren', 'Dueling'],
  greatWeapon: ['Kampf mit großen Waffen', 'Great Weapon Fighting'],
  protection: ['Schutz', 'Protection'],
  twoWeapon: ['Kampf mit zwei Waffen', 'Two-Weapon Fighting'],
};

/** Bogenwerte: Stile aus der Klasse. */
export const STYLE_KEYS = ['fightingStyle1', 'fightingStyle2'] as const;
/** Bogenwert: Stile aus Talenten statt einer Attributswerterhöhung (2024), mit Komma getrennt. */
export const STYLE_FEATS_KEY = 'fightingStyleFeats';

type Values = Readonly<Record<string, unknown>>;

export const styleFeats = (values: Values): FightingStyle[] => {
  const named = String(values[STYLE_FEATS_KEY] ?? '').split(',');
  return FIGHTING_STYLES.filter((s) => named.includes(s));
};

/** Stile, die der Bogen schon hat (aus Klasse oder Talent). */
export const takenStyles = (values: Values): FightingStyle[] => {
  const feats = styleFeats(values);
  return FIGHTING_STYLES.filter(
    (s) => feats.includes(s) || STYLE_KEYS.some((k) => values[k] === s),
  );
};
