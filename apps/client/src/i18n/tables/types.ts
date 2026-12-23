export const READY_GROUPS = ['people', 'places', 'story', 'loot', 'doom'] as const;
export type ReadyGroup = (typeof READY_GROUPS)[number];

/** Fertige Tabelle zum Übernehmen; Verweise `[Name]` zeigen auf andere fertige Tabellen. */
export interface ReadyTable {
  id: string;
  name: string;
  rows: readonly string[];
  dice?: string;
  /** Ohne Zurücklegen: Gezogenes kommt nicht wieder. */
  once?: boolean;
  /** Bereich im Dialog; fehlt = Baustein, der nur mit einer anderen Tabelle kommt. */
  group?: ReadyGroup;
}

/** Diese Tabelle würfelt der Knopf „NSC“. */
export const NPC_TABLE_ID = 'npc';
