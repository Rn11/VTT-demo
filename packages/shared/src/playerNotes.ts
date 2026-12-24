import { z } from 'zod';

/** Eigene Notiz eines Spielers: Nur er liest sie, geteilt (`shared`) auch die Spielleitung. */
export interface PlayerNote {
  id: string;
  /** Verfasser. */
  playerId: string;
  title: string;
  body: string;
  shared: boolean;
  updatedAt: number;
}

/** Höchstzahl je Spieler. */
export const MAX_PLAYER_NOTES = 200;
export const PLAYER_NOTE_BODY_MAX = 20_000;

const id = z.string().min(1).max(64);
const title = z.string().trim().min(1).max(120);
const body = z.string().max(PLAYER_NOTE_BODY_MAX);

export const playerNoteMessages = [
  /** Beginnt immer privat. */
  z.object({ type: z.literal('playerNote.create'), title, body }),
  z.object({
    type: z.literal('playerNote.update'),
    id,
    title: title.optional(),
    body: body.optional(),
    shared: z.boolean().optional(),
  }),
  z.object({ type: z.literal('playerNote.delete'), id }),
] as const;
