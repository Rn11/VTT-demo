import { z } from 'zod';
import { handShape } from './hand-schema';
import { HEIGHT_MAX } from './height';

/**
 * Wandstück als Strecke [x1, y1, x2, y2] in Kartenpixeln. Wände halten Licht auf.
 * Kein SL-Geheimnis: Spieler brauchen die Wände, um das Licht selbst zu berechnen. Nur dass eine
 * davon eine Geheimtür ist, erfahren sie nicht (`playerWalls` in doors.ts).
 *
 * Fünfter Wert: Oberkante in Feldern über dem Boden. Fehlt er, reicht die Wand bis zur Decke. Über
 * eine niedrige Wand sehen und ziehen alle, die mindestens so hoch fliegen (siehe `wallsAbove`).
 */
export type Wall = [x1: number, y1: number, x2: number, y2: number, top?: number];

/**
 * `secret`: für Spieler eine Wand, bis die SL sie aufdeckt (dann `door`).
 * `window`: Sicht und Licht gehen durch, Bewegung nur bei offenem Fenster.
 */
export const DOOR_KINDS = ['door', 'secret', 'window'] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];

/** Wie sich eine verschlossene Tür per Wurf öffnen lässt: Schloss knacken oder mit Gewalt. */
export const DOOR_WAYS = ['pick', 'force'] as const;
export type DoorWay = (typeof DOOR_WAYS)[number];

/** Höchster SG für Schlösser und Geheimtüren. */
export const DOOR_MAX_DC = 40;

/** Tür als Strecke wie eine Wand; geschlossen (`open: false`) hält sie Licht auf. */
export interface Door {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  open: boolean;
  /** Fehlt = gewöhnliche Tür. */
  kind?: DoorKind;
  /** Oberkante in Feldern (Gartentor); fehlt = bis zur Decke. */
  top?: number;
  /** Verschlossen. Spieler erfahren es erst beim Versuch (`known`). */
  locked?: boolean;
  /** SG, das Schloss zu knacken; fehlt = geht nicht. Nur die SL sieht ihn (ebenso die folgenden). */
  pickDc?: number;
  /** SG, die Tür aufzubrechen bzw. das Fenster einzuschlagen; fehlt = geht nicht. */
  forceDc?: number;
  /** SG, die Geheimtür per Suchen zu finden; fehlt = nur die SL deckt sie auf. */
  findDc?: number;
  /** Ein Spieler hat an der verschlossenen Tür gerüttelt: Alle wissen, dass sie zu ist. */
  known?: boolean;
  /** Fenster: Spieler können es öffnen und schließen. */
  opens?: boolean;
  /** Aufgebrochen oder eingeschlagen: steht offen, bis die SL sie schließt. */
  broken?: boolean;
  /** Ein Hebel hat die verschlossene Tür geöffnet und verriegelt sie beim Schließen wieder (nur SL). */
  relock?: boolean;
  /** Nur in der Fassung für Spieler: was sie an der verschlossenen Tür versuchen können. */
  ways?: DoorWay[];
}

export const MAX_WALLS = 1000;
export const MAX_DOORS = 200;
/** Kürzeste Tür (Kartenpixel). */
export const MIN_DOOR_LENGTH = 10;
/** Ecken je gezeichnetem Wandzug. */
export const WALL_MAX_POINTS = 100;
const COORD_MAX = 100_000;

const coord = z.number().min(-COORD_MAX).max(COORD_MAX);
const id = z.string().min(1).max(64);
/** Niedrigste Oberkante (Felder); darunter wäre es keine Wand mehr. */
export const WALL_TOP_MIN = 0.1;
export const wallTopSchema = z.number().finite().min(WALL_TOP_MIN).max(HEIGHT_MAX);

export const doorDcSchema = z.number().int().min(1).max(DOOR_MAX_DC);
/** SG und Fenster-Schalter (nur SL); null = kein SG, fehlende Felder bleiben. */
const doorSettings = {
  pickDc: doorDcSchema.nullable().optional(),
  forceDc: doorDcSchema.nullable().optional(),
  findDc: doorDcSchema.nullable().optional(),
  opens: z.boolean().optional(),
};
const doorSettingsSchema = z.object(doorSettings);
export type DoorSettings = z.infer<typeof doorSettingsSchema>;

export const wallMessages = [
  z.object({
    type: z.literal('walls.update'),
    sceneId: id,
    /** Wandzug: Ecken [x, y, x, y, …], mindestens eine Strecke. */
    add: z
      .array(coord)
      .min(4)
      .max(WALL_MAX_POINTS * 2)
      .refine((p) => p.length % 2 === 0)
      .optional(),
    /** Einzelne Wandstücke auf einmal (Vorschlag aus dem Kartenbild). */
    addWalls: z
      .array(z.tuple([coord, coord, coord, coord]))
      .min(1)
      .max(MAX_WALLS)
      .optional(),
    /** Oberkante des neuen Wandzugs bzw. der neuen Tür (Felder); fehlt = bis zur Decke. */
    top: wallTopSchema.optional(),
    /** Oberkante dieses vorhandenen Wandstücks ändern (null = bis zur Decke). */
    setTop: z
      .object({ wall: z.tuple([coord, coord, coord, coord]), top: wallTopSchema.nullable() })
      .optional(),
    /** Die letzten n Wandstücke entfernen (Rückgängig). */
    undo: z.number().int().min(1).max(WALL_MAX_POINTS).optional(),
    clear: z.boolean().optional(),
    /** Neue (geschlossene) Tür [x1, y1, x2, y2]. */
    addDoor: z
      .tuple([coord, coord, coord, coord])
      .refine(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1) >= MIN_DOOR_LENGTH)
      .optional(),
    /** Art und Schloss der neuen Tür. */
    doorKind: z.enum(DOOR_KINDS).optional(),
    doorLocked: z.boolean().optional(),
    doorSettings: doorSettingsSchema.optional(),
    /** Diese Tür entfernen. */
    removeDoor: id.optional(),
  }),
  /** Tür öffnen/schließen: SL und Spieler (nur in der Szene, die gerade läuft). */
  z.object({
    type: z.literal('door.toggle'),
    sceneId: id,
    id,
    open: z.boolean(),
  }),
  /**
   * Verschlossene Tür per Wurf öffnen (nur Spieler, eigene Figur daneben). `tokenId`: welche eigene
   * Figur es versucht; fehlt = die erste an der Tür.
   */
  z.object({
    type: z.literal('door.try'),
    sceneId: id,
    id,
    way: z.enum(DOOR_WAYS),
    tokenId: id.optional(),
    advantage: z.enum(['normal', 'advantage', 'disadvantage']).optional(),
    ...handShape,
  }),
  /** Mit einer eigenen Figur nach Geheimtüren in der Nähe suchen (nur Spieler). */
  z.object({
    type: z.literal('door.search'),
    tokenId: id,
    advantage: z.enum(['normal', 'advantage', 'disadvantage']).optional(),
    ...handShape,
  }),
  /** Art, Schloss oder Höhe einer Tür ändern (nur SL); `kind: 'door'` deckt eine Geheimtür auf. */
  z.object({
    type: z.literal('door.update'),
    sceneId: id,
    id,
    kind: z.enum(DOOR_KINDS).optional(),
    locked: z.boolean().optional(),
    top: wallTopSchema.nullable().optional(),
    ...doorSettings,
  }),
] as const;

const withDoors = (walls: readonly Wall[], doors: readonly Door[]): Wall[] =>
  doors.length ? [...walls, ...doors.map(doorWall)] : (walls as Wall[]);

/** Strecke einer Tür als Wandstück. */
export const doorWall = (d: Pick<Door, 'x1' | 'y1' | 'x2' | 'y2' | 'top'>): Wall =>
  withTop([d.x1, d.y1, d.x2, d.y2], d.top);

/** Dasselbe Wandstück mit anderer Oberkante (ohne = bis zur Decke). */
export const withTop = ([x1, y1, x2, y2]: Wall, top?: number | null): Wall =>
  top === undefined || top === null ? [x1, y1, x2, y2] : [x1, y1, x2, y2, top];

/** Hält die Wand jemanden in dieser Höhe (Felder) noch auf? */
const reachesAbove = (w: Wall, height: number): boolean => w[4] === undefined || w[4] > height;

/**
 * Wände, die zwischen zwei Punkten noch im Weg stehen, wenn der höhere von beiden in `height`
 * (Felder) liegt: Wer über die Oberkante ragt, sieht hinüber und wird von drüben gesehen.
 */
export function wallsAbove(walls: readonly Wall[], height: number): readonly Wall[] {
  return walls.some((w) => !reachesAbove(w, height))
    ? walls.filter((w) => reachesAbove(w, height))
    : walls;
}

/** Was Licht und Sicht aufhält: alle Wände plus geschlossene Türen, aber keine Fenster. */
export function blockingWalls(walls: readonly Wall[], doors: readonly Door[]): Wall[] {
  return withDoors(
    walls,
    doors.filter((d) => !d.open && d.kind !== 'window'),
  );
}

/** Was Figuren aufhält: wie `blockingWalls`, dazu Fenster. */
export function movementWalls(walls: readonly Wall[], doors: readonly Door[]): Wall[] {
  return withDoors(
    walls,
    doors.filter((d) => !d.open),
  );
}

/** Wandzug in einzelne Strecken zerlegen (Strecken ohne Länge fallen weg). */
export function wallsFromPolyline(points: number[], top?: number): Wall[] {
  const out: Wall[] = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const w = withTop([points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!], top);
    if (w[0] !== w[2] || w[1] !== w[3]) out.push(w);
  }
  return out;
}

const EPS = 1e-4;
/** Strahlen ringsum, auch ohne Wände. */
const CIRCLE_STEPS = 48;
/** Punkte so nah (Kartenpixel) am Rand liegen noch darin. */
const EDGE_EPS = 1e-6;
/** Treffer näher als das (Kartenpixel) zählen nicht. */
const MIN_HIT = 0.01;

/** Abstand entlang des Strahls (origin + t·dir) bis zur Strecke, oder Infinity. */
function rayHit(ox: number, oy: number, dx: number, dy: number, w: Wall): number {
  const [x1, y1, x2, y2] = w;
  const sx = x2 - x1;
  const sy = y2 - y1;
  const den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-12) return Infinity;
  const t = ((x1 - ox) * sy - (y1 - oy) * sx) / den;
  const u = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
  // Steht das Licht direkt auf der Wand (Tür), hält diese Wand es nicht auf.
  return t >= MIN_HIT && u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
}

/** Sichtbereich samt Winkel je Ecke: So lässt sich ein Punkt ohne Gang über alle Kanten prüfen. */
export interface SightPiece {
  x: number;
  y: number;
  r: number;
  /** Winkel der Ecken, aufsteigend. */
  angles: readonly number[];
  poly: readonly number[];
}

function castRays(
  ox: number,
  oy: number,
  radius: number,
  walls: readonly Wall[],
  circleSteps = CIRCLE_STEPS,
): SightPiece {
  // Nächste Wände zuerst: Der Strahl ist fertig, sobald die übrigen weiter weg sind als sein Treffer.
  const relevant = walls
    .map((w) => ({ w, far: distanceToSegment(ox, oy, w) }))
    .filter((x) => x.far <= radius)
    .sort((a, b) => a.far - b.far);
  const angles: number[] = [];
  for (let i = 0; i < circleSteps; i++) angles.push((i / circleSteps) * Math.PI * 2 - Math.PI);
  for (const { w } of relevant) {
    for (const [x, y] of [
      [w[0], w[1]],
      [w[2], w[3]],
    ] as const) {
      const a = Math.atan2(y - oy, x - ox);
      angles.push(a - EPS, a, a + EPS);
    }
  }
  angles.sort((a, b) => a - b);
  const out: number[] = [];
  for (const a of angles) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let t = radius;
    for (const { w, far } of relevant) {
      if (far > t) break;
      t = Math.min(t, rayHit(ox, oy, dx, dy, w));
    }
    out.push(ox + dx * t, oy + dy * t);
  }
  return { x: ox, y: oy, r: radius, angles, poly: out };
}

/**
 * Sichtbereich ab einem Punkt bis zum Radius, begrenzt durch Wände (Strahlen zu allen Wandecken).
 * Ergebnis: Polygon [x, y, x, y, …] im Uhrzeigersinn nach Winkel sortiert.
 */
export const visibilityPolygon = (
  ox: number,
  oy: number,
  radius: number,
  walls: readonly Wall[],
  circleSteps = CIRCLE_STEPS,
): number[] => [...castRays(ox, oy, radius, walls, circleSteps).poly];

/** Wie `visibilityPolygon`, für viele Punktprüfungen (`inSightPiece`). */
export const sightPiece = (p: { x: number; y: number }, r: number, walls: readonly Wall[]) =>
  castRays(p.x, p.y, r, walls);

/** Liegt der Punkt im Sichtbereich? Sucht das Dreieck zwischen den zwei Strahlen links und rechts. */
export function inSightPiece(s: SightPiece, x: number, y: number): boolean {
  if (Math.hypot(x - s.x, y - s.y) > s.r + EDGE_EPS) return false;
  const angle = Math.atan2(y - s.y, x - s.x);
  const n = s.angles.length;
  let low = 0;
  let high = n;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (s.angles[mid]! <= angle) low = mid + 1;
    else high = mid;
  }
  const a = (low + n - 1) % n;
  const b = low % n;
  const [ax, ay] = [s.poly[2 * a]!, s.poly[2 * a + 1]!];
  const [bx, by] = [s.poly[2 * b]!, s.poly[2 * b + 1]!];
  const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  return side >= -EDGE_EPS * Math.hypot(bx - ax, by - ay);
}

/**
 * Kreuzt oder berührt der Weg (x1,y1)→(x2,y2) eine Wand oder geschlossene Tür? Wer genau auf
 * der Wand startet (z. B. in einer eben geschlossenen Tür), darf sich wegbewegen. `height`: Höhe
 * in Feldern (bei Sichtlinien die größere); niedrigere Wände zählen dann nicht.
 */
export function crossesWall(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  walls: readonly Wall[],
  height = 0,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return false;
  return walls.some((w) => {
    if (!reachesAbove(w, height)) return false;
    const [wx1, wy1, wx2, wy2] = w;
    const sx = wx2 - wx1;
    const sy = wy2 - wy1;
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-12) return false; // parallel: entlang der Wand ist erlaubt
    const t = ((wx1 - x1) * sy - (wy1 - y1) * sx) / den; // Anteil des Wegs bis zur Wand
    const u = ((wx1 - x1) * dy - (wy1 - y1) * dx) / den; // Stelle auf der Wand
    return t > 1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9;
  });
}

/** Wie weit (Kartenpixel) ein Punkt von einer Strecke entfernt ist. */
export function distanceToSegment(px: number, py: number, w: Wall): number {
  const [x1, y1, x2, y2] = w;
  const sx = x2 - x1;
  const sy = y2 - y1;
  const len2 = sx * sx + sy * sy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * sx + (py - y1) * sy) / len2)) : 0;
  return Math.hypot(x1 + t * sx - px, y1 + t * sy - py);
}

/** Spieler erreichen eine Tür nur mit eigener Figur in dieser Nähe (Felder ab Figurrand). */
export const DOOR_REACH_CELLS = 1.5;
/** So nah (Felder) an der Figur findet eine Suche Geheimtüren. */
export const SEARCH_REACH_CELLS = 3;

/** Schneidet irgendeine Teilstrecke des Pfads eine Wand? */
export function pathCrossesWall(
  points: readonly { x: number; y: number }[],
  walls: readonly Wall[],
  height = 0,
): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (crossesWall(a.x, a.y, b.x, b.y, walls, height)) return true;
  }
  return false;
}
