import { z } from 'zod';

/** Eintrag im gemeinsamen Tagebuch: alle am Tisch lesen und schreiben (z. B. Questlog, Hinweise). */
export interface JournalEntry {
  id: string;
  title: string;
  body: string;
  /** Wer zuletzt geändert hat (Anzeigename). */
  editedBy: string;
  updatedAt: number;
}

export const MAX_JOURNAL_ENTRIES = 200;
export const JOURNAL_BODY_MAX = 20_000;

const id = z.string().min(1).max(64);
const title = z.string().trim().min(1).max(120);
const body = z.string().max(JOURNAL_BODY_MAX);

export const journalMessages = [
  z.object({ type: z.literal('journal.create'), title, body }),
  z.object({
    type: z.literal('journal.update'),
    id,
    title: title.optional(),
    body: body.optional(),
  }),
  z.object({ type: z.literal('journal.delete'), id }),
] as const;
