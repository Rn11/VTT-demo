import type { CompendiumSystem, Condition } from '@vtt/shared';

/** [Deutsch, Englisch] */
export type Bi = readonly [string, string];

/** Abschnitte der Regelhilfe in Anzeigereihenfolge. */
export const RULE_GROUPS = ['checks', 'actions', 'combat', 'conditions'] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

/** Ein Eintrag zum Nachschlagen; `text` darf die Formatierung aus `lib/markdown.ts` nutzen. */
export interface RuleSource {
  key: string;
  group: RuleGroup;
  title: Bi;
  text: Bi;
  /** Steht nur auf dem SL-Schirm (Übersicht für Spieler, kein Geheimnis). */
  gm?: boolean;
}

/** Zustände erklärt; Titel kommen aus `cond_*`. */
export type ConditionTexts = Record<Condition, Bi>;

export interface RuleBook {
  entries: readonly RuleSource[];
  conditions: ConditionTexts;
}

export type RuleBooks = Record<CompendiumSystem, RuleBook>;
