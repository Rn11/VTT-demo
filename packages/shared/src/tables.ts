import { z } from 'zod';

/**
 * Zufallstabelle der Spielleitung, z. B. Begegnungen. Zeilen sind gleich wahrscheinlich oder tragen
 * Bereiche (`1–3: Goblins`), siehe `tableRows.ts`.
 */
export interface RollTable {
  id: string;
  name: string;
  rows: string[];
  /** Würfelausdruck für die Tabelle (z. B. `2W6`); leer = passend zu den Zeilen. */
  dice: string;
  /** Bild je Zeile, gleich lang wie `rows`. */
  images: (string | null)[];
  /** Ziehen ohne Zurücklegen: Gezogene Zeilen werden abgehakt und kommen nicht wieder. */
  once: boolean;
  /** Abgehakte Zeilen, gleich lang wie `rows`; zählt nur mit `once`. */
  used: boolean[];
  updatedAt: number;
}

export const MAX_TABLE_ROWS = 200;
export const MAX_ROW_LENGTH = 500;
export const MAX_TABLE_NAME = 80;
export const MAX_TABLE_DICE = 40;

/** Einzelner Wurf hinter einem Ergebnis: Würfelausdruck oder Name der Untertabelle samt Zahl. */
export interface TableStep {
  label: string;
  total: number;
  /** `label` ist ein Würfelausdruck (Anzeige übersetzt W/d). */
  dice: boolean;
}

/** Vorschlag nach dem Würfeln; der Server merkt ihn sich bis zur Übernahme (`resultId`). */
export interface TableProposal {
  tableId: string;
  resultId: string;
  /** Gezogene Zeile. */
  index: number;
  /** Fertiger Text: Würfel ausgewürfelt, Untertabellen eingesetzt. */
  text: string;
  image: string | null;
  steps: TableStep[];
  hidden: boolean;
  /** Für das Beutefenster gewürfelt: schon abgehakt, nichts zu übernehmen. */
  loot?: boolean;
}

/** Textschlüssel der Ereigniskarte (Parameter `table`, `result`). */
export const TABLE_EVENT_KEY = 'logTableEvent';

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(MAX_TABLE_NAME);
const rows = z.array(z.string().max(MAX_ROW_LENGTH)).max(MAX_TABLE_ROWS);
const dice = z.string().trim().max(MAX_TABLE_DICE);
const index = z
  .number()
  .int()
  .min(0)
  .max(MAX_TABLE_ROWS - 1);

export const tableMessages = [
  z.object({
    type: z.literal('table.create'),
    name,
    rows,
    dice: dice.optional(),
    once: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('table.update'),
    id,
    name: name.optional(),
    rows: rows.optional(),
    dice: dice.optional(),
    once: z.boolean().optional(),
  }),
  z.object({ type: z.literal('table.delete'), id }),
  /** Zeile abhaken oder zurücklegen. */
  z.object({ type: z.literal('table.mark'), id, index, used: z.boolean() }),
  /** Alle Zeilen zurücklegen. */
  z.object({ type: z.literal('table.reset'), id }),
  /** Bild einer Zeile setzen oder entfernen. */
  z.object({ type: z.literal('table.image'), id, index, assetId: id.nullable() }),
  /**
   * Würfelt eine Zeile (mit `index`: nimmt genau diese); das Ergebnis geht nur an die anfragende
   * Spielleitung (`tableResult`).
   */
  z.object({
    type: z.literal('table.roll'),
    id,
    hidden: z.boolean(),
    index: index.optional(),
    /** Beute fürs Beutefenster: hakt sofort ab, statt auf die Übernahme zu warten. */
    loot: z.boolean().optional(),
  }),
  /** Übernimmt einen Vorschlag als Ereigniskarte ins Protokoll (`hidden` = nur Spielleitung). */
  z.object({ type: z.literal('table.accept'), id, resultId: id, hidden: z.boolean() }),
] as const;
