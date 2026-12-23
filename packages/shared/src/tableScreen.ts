import { z } from 'zod';

/**
 * Tisch-Bildschirm: Fernseher oder Beamer im selben Raum, der als Zuschauer verbunden ist. Die SL
 * steuert Ausschnitt und Drehung (`adventures.table_view`), das Gerät kennt seine echte Größe selbst.
 */

export const TABLE_TURNS = [0, 90, 180, 270] as const;
export type TableTurn = (typeof TABLE_TURNS)[number];

/** Welche Figuren der Bildschirm weglässt, weil Miniaturen darauf stehen. */
export const TABLE_HIDES = ['none', 'players', 'all'] as const;
export type TableHide = (typeof TABLE_HIDES)[number];

export const TABLE_CELLS_MIN = 2;
export const TABLE_CELLS_MAX = 200;
/** Ältere Ausschnitte fallen weg, damit die Liste bei vielen Szenen klein bleibt. */
const SPOTS_MAX = 100;
const COORD_MAX = 100_000;
const FRAME_MAX = 10_000_000;

/** Ausschnitt einer Szene: Mitte in Kartenpixeln, Breite in Feldern (null = ganze Karte passend). */
export interface TableSpot {
  x: number;
  y: number;
  cells: number | null;
}

export interface TableView {
  turn: TableTurn;
  hide: TableHide;
  /** Je Szene; ohne Eintrag ganze Karte. Der Bildschirm bekommt nur den seiner Szene. */
  spots: Record<string, TableSpot>;
}

export const DEFAULT_TABLE_VIEW: TableView = { turn: 0, hide: 'none', spots: {} };

/** Was ein Bildschirm gerade zeigt: Breite und Höhe in Kartenpixeln, ohne Drehung. */
export interface TableFrame {
  sceneId: string;
  w: number;
  h: number;
  /** Felder in echter Größe: Zoom der SL gilt dort nicht. */
  real: boolean;
}

const spotSchema = z.object({
  x: z.number().min(-COORD_MAX).max(COORD_MAX),
  y: z.number().min(-COORD_MAX).max(COORD_MAX),
  cells: z.number().min(TABLE_CELLS_MIN).max(TABLE_CELLS_MAX).nullable(),
});
const turnSchema = z.literal(TABLE_TURNS);
const hideSchema = z.enum(TABLE_HIDES);
const sceneIdSchema = z.string().min(1).max(64);
const sizeSchema = z.number().positive().max(FRAME_MAX);

export const tableScreenMessages = [
  /** Drehung und weggelassene Figuren (nur SL); fehlende Felder bleiben. */
  z.object({
    type: z.literal('screen.set'),
    turn: turnSchema.optional(),
    hide: hideSchema.optional(),
  }),
  /** Ausschnitt einer Szene (nur SL); null = ganze Karte. */
  z.object({
    type: z.literal('screen.spot'),
    sceneId: sceneIdSchema,
    spot: spotSchema.nullable(),
  }),
  /** Einzige Nachricht eines Zuschauers: So groß ist mein Ausschnitt (null = kein Tisch-Bildschirm mehr). */
  z.object({
    type: z.literal('screen.frame'),
    frame: z
      .object({ sceneId: sceneIdSchema, w: sizeSchema, h: sizeSchema, real: z.boolean() })
      .nullable(),
  }),
] as const;

/** Gespeicherten Stand lesen; Kaputtes fällt auf die Vorgabe zurück. */
export function normalizeTableView(raw: unknown): TableView {
  const given = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const spots = given['spots'] && typeof given['spots'] === 'object' ? given['spots'] : {};
  return {
    turn: turnSchema.catch(DEFAULT_TABLE_VIEW.turn).parse(given['turn']),
    hide: hideSchema.catch(DEFAULT_TABLE_VIEW.hide).parse(given['hide']),
    spots: Object.fromEntries(
      Object.entries(spots).flatMap(([id, spot]) => {
        const parsed = spotSchema.safeParse(spot);
        return parsed.success ? [[id, parsed.data]] : [];
      }),
    ),
  };
}

/** Ausschnitt einer Szene setzen oder löschen (null); der zuletzt gesetzte steht hinten. */
export function withTableSpot(view: TableView, sceneId: string, spot: TableSpot | null): TableView {
  const others = Object.entries(view.spots).filter(([id]) => id !== sceneId);
  const spots = spot ? [...others, [sceneId, spot] as const].slice(-SPOTS_MAX) : others;
  return { ...view, spots: Object.fromEntries(spots) };
}
