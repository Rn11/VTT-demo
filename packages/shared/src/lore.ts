import { z } from 'zod';
import { folderName } from './folders';
import { MAX_GAME_DAY } from './gametime';

/**
 * Verzeichnis der Personen und Orte (#230). Die SL legt Einträge an und deckt sie auf; bis dahin
 * erfahren Spieler nichts davon. An Aufgedecktes schreiben alle gemeinsam Anmerkungen.
 */
export const LORE_KINDS = ['person', 'place'] as const;
export type LoreKind = (typeof LORE_KINDS)[number];

export const MAX_LORE = 1000;
export const LORE_NAME_MAX = 120;
export const LORE_LINE_MAX = 300;
export const LORE_GM_TEXT_MAX = 20_000;
export const LORE_REMARKS_MAX = 100;
export const LORE_REMARK_MAX = 500;

/** Verfasser aller Anmerkungen der Spielleitung (auch der zweiten). */
export const LORE_GM_AUTHOR = 'gm';

export interface LoreRemark {
  id: string;
  /** Spieler-ID oder `LORE_GM_AUTHOR`; leer = aus einem Import. */
  authorId: string;
  /** Name beim Schreiben: bleibt lesbar, wenn der Spieler geht. */
  author: string;
  text: string;
}

export interface LoreEntry {
  id: string;
  kind: LoreKind;
  name: string;
  /** Ein Satz für alle. */
  line: string;
  assetId: string | null;
  /** Eintrag, zu dem dieser gehört (ein Ort); für Spieler nur, wenn sie ihn kennen. */
  placeId: string | null;
  /** Spieltag; für Spieler nur bei eingeblendeter Spielzeit. */
  day: number | null;
  /** Nur für die SL; bei Spielern leer. */
  gmText: string;
  /** Für alle Spieler aufgedeckt. */
  shown: boolean;
  /** Solange nicht für alle: nur diese Spieler kennen ihn. Bei Spielern immer leer. */
  playerIds: string[];
  /** Ordner der SL; bei Spielern leer. */
  folder: string;
  remarks: LoreRemark[];
}

const id = z.string().min(1).max(64);
export const loreFields = {
  kind: z.enum(LORE_KINDS),
  name: z.string().trim().min(1).max(LORE_NAME_MAX),
  line: z.string().trim().max(LORE_LINE_MAX),
  assetId: id.nullable(),
  placeId: id.nullable(),
  day: z.number().int().min(1).max(MAX_GAME_DAY).nullable(),
  gmText: z.string().max(LORE_GM_TEXT_MAX),
  shown: z.boolean(),
  playerIds: z.array(id).max(50).optional(),
  folder: folderName.optional(),
};
export const loreRemarkText = z.string().trim().min(1).max(LORE_REMARK_MAX);

export const loreMessages = [
  z.object({ type: z.literal('lore.create'), ...loreFields }),
  z.object({ type: z.literal('lore.update'), id, ...z.object(loreFields).partial().shape }),
  z.object({ type: z.literal('lore.delete'), id }),
  /** Anmerkung schreiben; mit `remarkId` die eigene ändern (auch Spieler). */
  z.object({
    type: z.literal('lore.remark'),
    id,
    remarkId: id.optional(),
    text: loreRemarkText,
  }),
  /** Eigene Anmerkung löschen, die SL jede. */
  z.object({ type: z.literal('lore.unremark'), id, remarkId: id }),
] as const;
