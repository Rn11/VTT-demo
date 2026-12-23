import type { StatblockLang } from './text';

/** Rettungswürfe und Fertigkeiten als Text („GES +6, Wahrnehmung +13“) ↔ Bogenfelder (D&D 5e). */

/** Feld → [Anzeige de, Anzeige en, weitere Schreibweisen …]. */
const NAMES: Record<string, readonly [string, string, ...string[]]> = {
  saveStr: ['STR', 'Str', 'Stärke', 'Strength', 'STÄ', 'ST'],
  saveDex: ['GES', 'Dex', 'Geschicklichkeit', 'Dexterity', 'GE'],
  saveCon: ['KON', 'Con', 'Konstitution', 'Constitution', 'KO'],
  saveInt: ['INT', 'Int', 'Intelligenz', 'Intelligence', 'IN'],
  saveWis: ['WEI', 'Wis', 'Weisheit', 'Wisdom', 'WE'],
  saveCha: ['CHA', 'Cha', 'Charisma', 'CH'],
  acrobatics: ['Akrobatik', 'Acrobatics'],
  arcana: ['Arkane Kunde', 'Arcana'],
  athletics: ['Athletik', 'Athletics'],
  performance: ['Auftreten', 'Performance'],
  intimidation: ['Einschüchtern', 'Intimidation', 'Einschüchterung'],
  sleightOfHand: ['Fingerfertigkeit', 'Sleight of Hand'],
  history: ['Geschichte', 'History'],
  medicine: ['Heilkunde', 'Medicine', 'Medizin'],
  stealth: ['Heimlichkeit', 'Stealth'],
  animalHandling: ['Mit Tieren umgehen', 'Animal Handling', 'Umgang mit Tieren'],
  insight: ['Motiv erkennen', 'Insight'],
  investigation: ['Nachforschungen', 'Investigation', 'Nachforschung'],
  nature: ['Naturkunde', 'Nature'],
  religion: ['Religion', 'Religion'],
  deception: ['Täuschen', 'Deception', 'Täuschung'],
  survival: ['Überlebenskunst', 'Survival'],
  persuasion: ['Überzeugen', 'Persuasion', 'Überredung', 'Überreden'],
  perception: ['Wahrnehmung', 'Perception'],
  init: ['Initiative', 'Initiative'],
  prof: ['Übungsbonus', 'Proficiency Bonus'],
  spellDc: ['Zauber-SG', 'Spell DC', 'Spell save DC', 'Zauberrettungswurf-SG'],
};

const BY_NAME = new Map(
  Object.entries(NAMES).flatMap(([key, names]) =>
    names.map((n) => [n.toLowerCase(), key] as const),
  ),
);
const ENTRY = new RegExp(
  `(?<![\\p{L}-])(${[...BY_NAME.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])\\s*:?\\s*([+-]?)\\s*(\\d{1,2})(?!\\d)`,
  'giu',
);
const MIN = -20;
const MAX = 40;

export interface ParsedBonuses {
  bonuses: Record<string, number>;
  /** Text, der zu keinem Feld passt. */
  rest: string;
}

export function parseBonuses(text: string): ParsedBonuses {
  const bonuses: Record<string, number> = {};
  const rest = text
    .replace(ENTRY, (_all, name: string, sign: string, digits: string) => {
      const value = Number(digits) * (sign === '-' ? -1 : 1);
      bonuses[BY_NAME.get(name.toLowerCase())!] = Math.min(MAX, Math.max(MIN, value));
      return '';
    })
    .replace(/^[\s,;.]+|[\s,;.]+$/g, '')
    .replace(/\s*,(?:\s*,)+/g, ',');
  return { bonuses, rest };
}

/** Anzeige im Editor; `parseBonuses` liest sie zurück. */
export function formatBonuses(
  bonuses: Readonly<Record<string, number>>,
  lang: StatblockLang,
): string {
  return Object.entries(bonuses)
    .flatMap(([key, value]) => {
      const names = NAMES[key];
      if (!names) return [];
      const sign = value >= 0 && key !== 'spellDc' ? '+' : '';
      return [`${names[lang === 'de' ? 0 : 1]} ${sign}${value}`];
    })
    .join(', ');
}
