import {
  COMPENDIUM_SYSTEMS,
  CONDITIONS,
  DEFAULT_EDITION,
  type Edition,
  adventureSystem,
  type Character,
  type CompendiumSystem,
  type Condition,
  type HouseRule,
} from '@vtt/shared';
import { lang, t, type TextKey } from '../i18n';
import { RULE_GROUPS, ruleBook, type RuleGroup } from '../i18n/rules';

/** Abschnitte der Regelhilfe: die eingebauten und davor die Hausregeln der SL. */
export type RuleSection = RuleGroup | 'house';
export const RULE_SECTIONS: readonly RuleSection[] = ['house', ...RULE_GROUPS];

/** Eintrag der Regelhilfe in der aktuellen Sprache. */
export interface Rule {
  /** Bei Hausregeln ihre ID. */
  key: string;
  group: RuleSection;
  title: string;
  /** Mit Formatierung (`lib/markdown.ts`). */
  text: string;
  gm: boolean;
}

export const RULE_GROUP_LABEL: Record<RuleSection, TextKey> = {
  house: 'houseRules',
  checks: 'rules_checks',
  actions: 'rules_actions',
  combat: 'rules_combat',
  conditions: 'rules_conditions',
};

/** Schlüssel des Eintrags, der einen Zustand erklärt. */
export const conditionKey = (c: Condition): string => `cond-${c}`;

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Einträge eines Systems; Spieler ohne die Übersichten vom SL-Schirm. */
export function rulesFor(
  system: CompendiumSystem,
  isGm: boolean,
  edition: Edition = DEFAULT_EDITION,
): Rule[] {
  const at = lang === 'de' ? 0 : 1;
  const book = ruleBook(system, edition);
  return [
    ...book.entries
      .filter((e) => isGm || !e.gm)
      .map((e) => ({
        key: e.key,
        group: e.group,
        title: e.title[at],
        text: e.text[at],
        gm: e.gm === true,
      })),
    ...CONDITIONS.map((c) => ({
      key: conditionKey(c),
      group: 'conditions' as const,
      title: upperFirst(t(`cond_${c}` as TextKey)),
      text: book.conditions[c][at],
      gm: false,
    })),
  ];
}

/** Hausregeln als Einträge, nach Titel; der Server hat für Spieler schon gefiltert. */
export const houseRulesOf = (rules: Readonly<Record<string, HouseRule>>): Rule[] =>
  Object.values(rules)
    .map((r) => ({
      key: r.id,
      group: 'house' as const,
      title: r.title,
      text: r.body,
      gm: !r.shown,
    }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));

const storageKey = (adventureId: string) => `vtt.rules.${adventureId}`;

function chosenSystem(adventureId: string | undefined): CompendiumSystem | null {
  if (!adventureId) return null;
  try {
    const stored = localStorage.getItem(storageKey(adventureId));
    return COMPENDIUM_SYSTEMS.find((x) => x === stored) ?? null;
  } catch {
    // Kein Speicher (privates Fenster): dann gilt das abgeleitete System.
    return null;
  }
}

let choices = 0;

/** Zählt die Wechsel des Systems: Wer Einträge zwischenspeichert, merkt daran, dass sie veralten. */
export const rulesVersion = (): number => choices;

/** Auf diesem Gerät gewähltes System merken. */
export function chooseSystem(adventureId: string, system: CompendiumSystem): void {
  choices += 1;
  try {
    localStorage.setItem(storageKey(adventureId), system);
  } catch {
    /* privates Fenster: Wahl gilt nur, solange der Dialog offen ist */
  }
}

/** System der Regelhilfe: gewählt, sonst aus den Bögen abgeleitet, sonst D&D 5e. */
export function rulesSystem(s: {
  adventure: { id: string } | null;
  characters: Readonly<Record<string, Character>>;
}): CompendiumSystem {
  return chosenSystem(s.adventure?.id) ?? adventureSystem(Object.values(s.characters)) ?? 'dnd5e';
}
