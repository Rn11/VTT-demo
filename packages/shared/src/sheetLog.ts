import { z } from 'zod';
import type { Condition, SheetItem } from './types';

/**
 * Verlauf eines Spielerbogens: wer wann was geändert hat (server/sheetLog.ts). Besitzer und SL lesen
 * ihn auf Anfrage; er steht weder im Export noch in der Charakterdatei.
 */

/** So viele Einträge bleiben je Bogen. */
export const SHEET_LOG_KEEP = 100;
/** So viele Änderungen zählt ein Eintrag einzeln auf. */
export const SHEET_LOG_CHANGES = 40;

export const SHEET_CAUSES = [
  'edit',
  'levelUp',
  'rest',
  'prepare',
  'form',
  'hp',
  'items',
  'use',
  'undo',
  'auto',
  'other',
] as const;
/** Wodurch sich der Bogen geändert hat. */
export type SheetCause = (typeof SHEET_CAUSES)[number];

export type SheetLogValue = string | number | boolean | null;

/** Was sich an einem Gegenstand geändert hat; Notiz und Werte nur als Tatsache, ohne Inhalt. */
export type SheetItemBit =
  | { prop: 'name' | 'qty' | 'uses'; from: string; to: string }
  | { prop: 'equipped' | 'attuned' | 'prepared'; on: boolean }
  | { prop: 'note' | 'stats' };

export type SheetChange =
  | { t: 'field'; key: string; from: SheetLogValue; to: SheetLogValue }
  | { t: 'name'; from: string; to: string }
  /** Eigenes Feld; null = gab es nicht bzw. gibt es nicht mehr. */
  | { t: 'custom'; label: string; from: string | null; to: string | null }
  | { t: 'gain' | 'loss'; kind: SheetItem['kind']; name: string; qty: number }
  | { t: 'item'; kind: SheetItem['kind']; name: string; bits: SheetItemBit[] }
  | { t: 'condition'; condition: Condition; on: boolean }
  /** Gestalt angenommen bzw. beendet (null = eigene). */
  | { t: 'form'; from: string | null; to: string | null }
  | { t: 'quickRolls' }
  /** Weitere Änderungen, nicht einzeln aufgezählt. */
  | { t: 'more'; count: number };

export interface SheetLogEntry {
  id: string;
  at: number;
  /** Leer = der Tisch selbst (abgelaufene Zeit). */
  author: string;
  cause: SheetCause;
  changes: SheetChange[];
  undone: boolean;
  /** Darf der Betrachter den Schritt zurücknehmen? */
  undo: boolean;
  /** Schaden, Heilung, Reise: nimmt das Protokoll bzw. „Rückgängig“ der Karte zurück. */
  elsewhere: boolean;
}

const id = z.string().min(1).max(64);

export const sheetLogMessages = [
  /** Verlauf anfordern; Antwort `sheetLog` nur an diese Verbindung. */
  z.object({ type: z.literal('sheet.log'), characterId: id }),
  /** Einen Schritt zurücknehmen; Späteres bleibt. */
  z.object({ type: z.literal('sheet.undo'), id }),
] as const;
