import { z } from 'zod';

/** Zufallstabelle der Spielleitung, z. B. Begegnungen. Jede Zeile ist ein gleich wahrscheinliches Ergebnis. */
export interface RollTable {
  id: string;
  name: string;
  rows: string[];
  updatedAt: number;
}

export const MAX_TABLE_ROWS = 200;

/** Textschlüssel der Ereigniskarte (Parameter `table`, `result`). */
export const TABLE_EVENT_KEY = 'logTableEvent';

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);

export const tableMessages = [
  z.object({
    type: z.literal('table.create'),
    name,
    rows: z.array(z.string().max(500)).max(MAX_TABLE_ROWS),
  }),
  z.object({
    type: z.literal('table.update'),
    id,
    name: name.optional(),
    rows: z.array(z.string().max(500)).max(MAX_TABLE_ROWS).optional(),
  }),
  z.object({ type: z.literal('table.delete'), id }),
  /** Würfelt eine Zeile; das Ergebnis geht nur an die anfragende Spielleitung (`tableResult`). */
  z.object({ type: z.literal('table.roll'), id, hidden: z.boolean() }),
  /** Übernimmt eine Zeile als Ereigniskarte ins Protokoll (`hidden` = nur Spielleitung). */
  z.object({
    type: z.literal('table.accept'),
    id,
    index: z
      .number()
      .int()
      .min(0)
      .max(MAX_TABLE_ROWS - 1),
    hidden: z.boolean(),
  }),
] as const;
