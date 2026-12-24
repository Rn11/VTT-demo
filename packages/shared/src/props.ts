import { z } from 'zod';
import { snapToGrid, type Grid } from './grid';
import { leverSchema, type LeverTarget } from './lever-target';
import type { Bounds } from './prefabs';

/**
 * Objekte auf der Karte (Owlbear Props, Foundry Tiles): Bilder unter den Figuren, z. B. Möbel, Wagen
 * oder eine eingestürzte Decke (`scenes.props`, Reihenfolge = Stapel, letztes liegt oben). Nur die
 * SL legt sie ab. Mit zweitem Bild wechselt ein Klick das Aussehen (Truhe zu / auf).
 */
export interface SceneProp {
  id: string;
  /** Nur für die SL (Spieler bekommen ihn leer). */
  name: string;
  /** Mitte in Kartenpixeln. */
  x: number;
  y: number;
  /** Maße vor dem Drehen in Kartenpixeln. */
  w: number;
  h: number;
  /** Drehung im Uhrzeigersinn, 0 bis unter 360 Grad. */
  angle: number;
  assetId: string;
  /** Zweites Bild; Spieler erfahren nicht, dass es eines gibt. */
  altId: string | null;
  /** Gerade das zweite Bild zeigen. */
  swapped: boolean;
  visible: boolean;
  /** Gegen versehentliches Verschieben (nur Bedienung der SL). */
  locked: boolean;
  /** Spieler dürfen es mit einer Figur daneben bedienen. */
  usable?: boolean;
  /** Schalter: Das hier legt ein Klick um (nur SL, siehe levers.ts). */
  lever?: LeverTarget[];
}

/** Höchstzahl je Szene. */
export const PROPS_MAX = 200;
export const PROP_NAME_MAX = 60;
export const PROP_MIN_PX = 8;
export const PROP_MAX_PX = 20_000;
/** Längste Kante eines neuen Objekts in Feldern. */
export const PROP_NEW_CELLS = 2;
/** Raster beim Drehen mit Einrasten (Grad). */
export const PROP_ANGLE_STEP = 15;
/** Prüfpunkte je Kante, ob Spieler ein Objekt sehen. */
const MAX_SAMPLES = 24;

const COORD_MAX = 100_000;
const id = z.string().min(1).max(64);
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const edge = z.number().finite().min(PROP_MIN_PX).max(PROP_MAX_PX);

const look = {
  name: z.string().trim().max(PROP_NAME_MAX),
  angle: z.number().finite().min(0).lt(360),
  assetId: id,
  altId: id.nullable(),
  swapped: z.boolean(),
  visible: z.boolean(),
  locked: z.boolean(),
  usable: z.boolean().optional(),
  lever: leverSchema.optional(),
};

export const propSchema = z.object({ id, x: coord, y: coord, w: edge, h: edge, ...look });

/** Im Baustein (Maße in Feldern, bezogen auf die Setzstelle). */
export const prefabPropSchema = z.object({
  id,
  x: z.number().finite().min(-20_000).max(20_000),
  y: z.number().finite().min(-20_000).max(20_000),
  w: z.number().finite().positive().max(20_000),
  h: z.number().finite().positive().max(20_000),
  ...look,
});

const patchSchema = propSchema.omit({ id: true }).partial();
export type PropPatch = z.infer<typeof patchSchema>;

/** Alle nur für die Spielleitung, außer `prop.use`. */
export const propMessages = [
  /** Neues Objekt; Größe nach dem Seitenverhältnis des Bilds. */
  z.object({
    type: z.literal('prop.add'),
    sceneId: id,
    assetId: id,
    x: coord,
    y: coord,
    /** Vorgabe: Spieler sehen das neue Objekt. */
    visible: z.boolean().optional(),
  }),
  z.object({ type: z.literal('prop.copy'), sceneId: id, id }),
  z.object({ type: z.literal('prop.update'), sceneId: id, id, patch: patchSchema }),
  /** Im Stapel ganz nach vorn oder hinten. */
  z.object({ type: z.literal('prop.order'), sceneId: id, id, to: z.enum(['front', 'back']) }),
  z.object({ type: z.literal('prop.remove'), sceneId: id, id }),
  /** Bedienen: SL immer, Spieler an freigegebenen Objekten neben ihrer Figur. */
  z.object({ type: z.literal('prop.use'), sceneId: id, id }),
] as const;

type Point = { x: number; y: number };
export type PropBox = Pick<SceneProp, 'x' | 'y' | 'w' | 'h' | 'angle'>;

export const clampEdge = (px: number): number =>
  Math.min(PROP_MAX_PX, Math.max(PROP_MIN_PX, Math.round(px)));

export const normalizeAngle = (deg: number): number => ((Math.round(deg) % 360) + 360) % 360;

/** Maße eines neuen Objekts: längste Kante `PROP_NEW_CELLS` Felder. */
export function newPropSize(
  image: { width: number | null; height: number | null },
  gridSize: number,
): { w: number; h: number } {
  const iw = image.width || 1;
  const ih = image.height || 1;
  const k = (PROP_NEW_CELLS * gridSize) / Math.max(iw, ih);
  return { w: clampEdge(iw * k), h: clampEdge(ih * k) };
}

/** Größe ändern, ohne das Seitenverhältnis zu verlieren (an den Grenzen gemeinsam gekappt). */
export function scaleProp(p: { w: number; h: number }, factor: number): { w: number; h: number } {
  const min = PROP_MIN_PX / Math.min(p.w, p.h);
  const max = PROP_MAX_PX / Math.max(p.w, p.h);
  const k = Math.min(max, Math.max(min, factor));
  return { w: clampEdge(p.w * k), h: clampEdge(p.h * k) };
}

/** Kartenpunkt im ungedrehten Rahmen des Objekts (Ursprung = Mitte). */
export function toPropSpace(p: Point, o: PropBox): Point {
  const a = (-o.angle * Math.PI) / 180;
  const dx = p.x - o.x;
  const dy = p.y - o.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

/** Umkehrung von `toPropSpace`. */
export function fromPropSpace(p: Point, o: PropBox): Point {
  const a = (o.angle * Math.PI) / 180;
  return {
    x: o.x + p.x * Math.cos(a) - p.y * Math.sin(a),
    y: o.y + p.x * Math.sin(a) + p.y * Math.cos(a),
  };
}

export function inProp(p: Point, o: PropBox, pad = 0): boolean {
  const q = toPropSpace(p, o);
  return Math.abs(q.x) <= o.w / 2 + pad && Math.abs(q.y) <= o.h / 2 + pad;
}

/** Oberstes Objekt unter einem Punkt. */
export function propAt<T extends PropBox>(props: readonly T[], p: Point): T | null {
  return props.findLast((o) => inProp(p, o)) ?? null;
}

/** Nächste Stelle des Objekts (steht der Punkt darin, er selbst). */
export function nearestOnProp(p: Point, o: PropBox): Point {
  const q = toPropSpace(p, o);
  const within = (v: number, half: number) => Math.min(half, Math.max(-half, v));
  return fromPropSpace({ x: within(q.x, o.w / 2), y: within(q.y, o.h / 2) }, o);
}

/** Tut sich etwas, wenn man es bedient (zweites Bild oder Schalter)? */
export const hasUse = (p: Pick<SceneProp, 'altId' | 'lever'>): boolean =>
  p.altId !== null || !!p.lever?.length;

/** Oberstes bedienbares Objekt unter einem Punkt; `isGm` = auch ohne Freigabe für Spieler. */
export const usablePropAt = (
  props: readonly SceneProp[],
  p: Point,
  isGm: boolean,
): SceneProp | null => propAt(isGm ? props.filter(hasUse) : props.filter((o) => o.usable), p);

/** Umschließendes Rechteck des gedrehten Objekts. */
export function propBounds(o: PropBox): Bounds {
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => fromPropSpace({ x: (sx! * o.w) / 2, y: (sy! * o.h) / 2 }, o));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * Beim Verschieben einrasten: linke obere Ecke auf halbe Felder (Hex: Mitte aufs Feld). So stehen
 * auch Möbel, die kleiner oder größer als ein Feld sind, sauber an Rasterlinien.
 */
export function snapProp(o: PropBox, grid: Grid): Point {
  if (grid.gridType === 'hex') return snapToGrid(o, 1, grid);
  const step = grid.gridSize / 2;
  const { left, top } = propBounds(o);
  const near = (v: number, offset: number) => Math.round((v - offset) / step) * step + offset;
  return {
    x: Math.round(o.x + near(left, grid.gridOffsetX) - left),
    y: Math.round(o.y + near(top, grid.gridOffsetY) - top),
  };
}

/**
 * Größe an der unteren rechten Ecke ziehen: Seitenverhältnis und obere linke Ecke bleiben.
 * `step` = Breite rastet auf dieses Maß ein (0 = frei).
 */
export function resizeProp(o: PropBox, p: Point, step: number): PropBox {
  const corner = fromPropSpace({ x: -o.w / 2, y: -o.h / 2 }, o);
  const q = toPropSpace(p, { ...o, ...corner });
  const free = (q.x * o.w + q.y * o.h) / (o.w ** 2 + o.h ** 2);
  const factor = step ? (Math.max(1, Math.round((free * o.w) / step)) * step) / o.w : free;
  const size = scaleProp(o, factor);
  const middle = fromPropSpace({ x: size.w / 2, y: size.h / 2 }, { ...o, ...corner });
  return { ...size, x: Math.round(middle.x), y: Math.round(middle.y), angle: o.angle };
}

/** Drehen am Griff über der Oberkante: Winkel, bei dem der Griff zum Punkt zeigt. */
export function turnProp(o: Point, p: Point, snap: boolean): number {
  const deg = (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI + 90;
  return normalizeAngle(snap ? Math.round(deg / PROP_ANGLE_STEP) * PROP_ANGLE_STEP : deg);
}

/** Sieht jemand, der die Punkte mit `sees` wahrnimmt, einen Teil des Objekts? Kanten zählen nicht. */
export function propSeen(
  o: PropBox,
  step: number,
  sees: (x: number, y: number) => boolean,
): boolean {
  const count = (len: number) => Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(len / step)));
  const [nx, ny] = [count(o.w), count(o.h)];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const p = fromPropSpace(
        { x: ((i + 0.5) / nx - 0.5) * o.w, y: ((j + 0.5) / ny - 0.5) * o.h },
        o,
      );
      if (sees(p.x, p.y)) return true;
    }
  return false;
}

/** Datei, die das Objekt gerade zeigt. */
export const propImage = (p: Pick<SceneProp, 'assetId' | 'altId' | 'swapped'>): string =>
  (p.swapped && p.altId) || p.assetId;

/** Objekte für Spieler: verborgene fehlen; Name, zweites Bild und woran ein Schalter hängt, bleiben SL-Wissen. */
export function playerProps(
  props: readonly SceneProp[],
  sees: (p: SceneProp) => boolean = () => true,
): SceneProp[] {
  return props
    .filter((p) => p.visible && sees(p))
    .map((p) => {
      const { usable, lever: _lever, ...shown } = p;
      return {
        ...shown,
        name: '',
        assetId: propImage(p),
        altId: null,
        swapped: false,
        locked: true,
        ...(usable && hasUse(p) ? { usable } : {}),
      };
    });
}

/**
 * Dateien umschreiben (Import) oder gelöschte entfernen (`file` = null): Fehlt das erste Bild,
 * rückt das zweite nach (verborgen, falls es Spieler noch nicht kannten); ohne Bild fällt das
 * Objekt weg.
 */
export function remapProps<T extends Pick<SceneProp, 'assetId' | 'altId' | 'swapped' | 'visible'>>(
  props: readonly T[],
  file: (old: string) => string | null,
): T[] {
  return props.flatMap((p): T[] => {
    const first = file(p.assetId);
    const second = p.altId ? file(p.altId) : null;
    if (first && second) return [{ ...p, assetId: first, altId: second }];
    if (first) return [{ ...p, assetId: first, altId: null, swapped: false }];
    if (!second) return [];
    const visible = p.visible && p.swapped;
    return [{ ...p, assetId: second, altId: null, swapped: false, visible }];
  });
}
