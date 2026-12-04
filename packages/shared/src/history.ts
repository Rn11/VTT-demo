import { z } from 'zod';

/** Schritte, die sich die Spielleitung je Abenteuer zum Rückgängigmachen merkt. */
export const HISTORY_LIMIT = 50;

/** Rückgängig/Wiederholen für Karten-, Figuren-, Wand-, Nebel- und Zeichenänderungen der SL. */
export const historyMessages = [
  z.object({ type: z.literal('history.undo') }),
  z.object({ type: z.literal('history.redo') }),
] as const;

/** Stand der Rückgängig-Liste (nur an die Spielleitung). */
export interface HistoryState {
  undo: number;
  redo: number;
}
