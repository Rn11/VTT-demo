import { create } from 'zustand';
import {
  TABLE_CELLS_MAX,
  TABLE_CELLS_MIN,
  TABLE_TURNS,
  type Me,
  type Scene,
  type TableHide,
  type TableSpot,
  type TableTurn,
  type Token,
} from '@vtt/shared';

/*
 * Tisch-Bildschirm: Fernseher oder Beamer im selben Raum. Ausschnitt und Drehung kommen von der SL
 * (Server), echte Größe und „an/aus“ gelten nur auf diesem Gerät.
 */

type MapSize = Pick<Scene, 'mapWidth' | 'mapHeight' | 'gridSize'>;
interface Size {
  width: number;
  height: number;
}

export const FIELD_CM_MIN = 0.5;
export const FIELD_CM_MAX = 20;
/** Übliche Miniaturen stehen auf 2,5-cm-Feldern. */
const FIELD_CM_DEFAULT = 2.5;
const PX_PER_CM_MIN = 1;
const PX_PER_CM_MAX = 1000;

export interface TableDevice {
  /** Dieses Gerät ist gerade Tisch-Bildschirm. */
  on: boolean;
  /** Felder in echter Größe statt nach Zoom der SL. */
  real: boolean;
  /** Kantenlänge eines Feldes in echt. */
  fieldCm: number;
  /**
   * Leserichtung: Drehung von Figuren, Blasen und Leisten im Uhrzeigersinn. 0 = lesbar von der unteren
   * Bildschirmkante, 90 = von der linken, 180 = von der oberen, 270 = von der rechten.
   */
  facing: TableTurn;
  /** Gemessene Gerätepixel je Zentimeter (null = noch nicht abgeglichen). */
  pxPerCm: number | null;
}

const DEFAULT_DEVICE: TableDevice = {
  on: false,
  real: false,
  fieldCm: FIELD_CM_DEFAULT,
  facing: 0,
  pxPerCm: null,
};
const KEY = 'vtt.tableScreen';

const within = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && v >= min && v <= max;

/** Gespeicherte Einstellung lesen; Kaputtes fällt auf die Vorgabe zurück. */
export function parseTableDevice(raw: string | null): TableDevice {
  let given: Partial<Record<keyof TableDevice, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (parsed && typeof parsed === 'object') given = parsed;
  } catch {
    /* unlesbar: Vorgabe */
  }
  const pxPerCm = within(given.pxPerCm, PX_PER_CM_MIN, PX_PER_CM_MAX) ? given.pxPerCm : null;
  return {
    on: given.on === true,
    real: given.real === true && pxPerCm !== null,
    fieldCm: within(given.fieldCm, FIELD_CM_MIN, FIELD_CM_MAX) ? given.fieldCm : FIELD_CM_DEFAULT,
    facing: TABLE_TURNS.find((turn) => turn === given.facing) ?? 0,
    pxPerCm,
  };
}

function initialDevice(): TableDevice {
  try {
    return parseTableDevice(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_DEVICE; // Speicher gesperrt
  }
}

export const useTableDevice = create<{
  device: TableDevice;
  set(patch: Partial<TableDevice>): void;
}>((set, get) => ({
  device: initialDevice(),
  set(patch) {
    const device = { ...get().device, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(device));
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    set({ device });
  },
}));

/** Läuft hier gerade der Tisch-Bildschirm? Nur echte Zuschauer, nicht die Spieleransicht der SL. */
export const isTableScreen = (me: Me | null, device: TableDevice): boolean =>
  device.on && me?.spectator === true && me.preview === undefined;

/** Leserichtung auf diesem Gerät; überall sonst 0. */
export const facingOf = (me: Me | null, device: TableDevice): TableTurn =>
  isTableScreen(me, device) ? device.facing : 0;

export const inRadians = (turn: TableTurn): number => (turn * Math.PI) / 180;

/** Gerätepixel je cm aus einem Balken bekannter Länge; null bei unbrauchbarem Messwert. */
export function measuredPxPerCm(barPx: number, dpr: number, cm: number): number | null {
  const v = (barPx * dpr) / cm;
  return within(v, PX_PER_CM_MIN, PX_PER_CM_MAX) ? v : null;
}

/** CSS-Pixel je Feld in echter Größe (null = Zoom der SL gilt); Browser-Zoom steckt in `dpr`. */
export const realFieldPx = (d: TableDevice, dpr: number): number | null =>
  d.real && d.pxPerCm !== null ? (d.fieldCm * d.pxPerCm) / dpr : null;

export interface TablePlace {
  scale: number;
  /** Bogenmaß. */
  rotation: number;
  /** Lage des Kartenursprungs auf dem Bildschirm. */
  x: number;
  y: number;
  /** Mitte in Kartenpixeln. */
  center: { x: number; y: number };
  /** Ausschnitt in Kartenpixeln, entlang der Bildschirmkanten. */
  w: number;
  h: number;
}

export const isQuarter = (turn: TableTurn): boolean => turn % 180 !== 0;

/** Lage der Karte auf einem Tisch-Bildschirm. */
export function placeTable(
  screen: Size,
  map: MapSize,
  view: { turn: TableTurn; spot: TableSpot | undefined; fieldPx: number | null },
): TablePlace {
  const { turn, spot, fieldPx } = view;
  const [mapW, mapH] = isQuarter(turn)
    ? [map.mapHeight, map.mapWidth]
    : [map.mapWidth, map.mapHeight];
  const whole = Math.min(screen.width / mapW, screen.height / mapH);
  const zoomed = spot?.cells ? screen.width / (spot.cells * map.gridSize) : whole;
  const scale = fieldPx === null ? zoomed : fieldPx / map.gridSize;
  // Verschoben, als Felder in echter Größe lagen: Ohne sie zählt wieder die ganze Karte.
  const center =
    spot && (spot.cells !== null || fieldPx !== null)
      ? { x: spot.x, y: spot.y }
      : { x: map.mapWidth / 2, y: map.mapHeight / 2 };
  const rotation = inRadians(turn);
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  return {
    scale,
    rotation,
    center,
    x: screen.width / 2 - (center.x * cos - center.y * sin) * scale,
    y: screen.height / 2 - (center.x * sin + center.y * cos) * scale,
    w: screen.width / scale,
    h: screen.height / scale,
  };
}

/** Breite in Feldern auf erlaubte Werte bringen. */
export const clampCells = (cells: number): number =>
  Math.min(TABLE_CELLS_MAX, Math.max(TABLE_CELLS_MIN, Math.round(cells * 10) / 10));

/** So viele Felder breit muss der Bildschirm zeigen, damit `area` (Kartenpixel) ganz zu sehen ist. */
export function cellsToShow(
  area: Size,
  gridSize: number,
  turn: TableTurn,
  frame: { w: number; h: number },
): number {
  const [w, h] = isQuarter(turn) ? [area.height, area.width] : [area.width, area.height];
  return clampCells(Math.max(w, (h * frame.w) / frame.h) / gridSize);
}

/** Steht für diese Figur eine Miniatur auf dem Bildschirm? */
export const standsAsMini = (hide: TableHide, tok: Pick<Token, 'ownerPlayerId'>): boolean =>
  hide === 'all' || (hide === 'players' && tok.ownerPlayerId !== null);
