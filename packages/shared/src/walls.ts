import { z } from 'zod';

/**
 * Wandstück als Strecke [x1, y1, x2, y2] in Kartenpixeln. Wände halten Licht auf.
 * Kein SL-Geheimnis: Spieler brauchen die Wände, um das Licht selbst zu berechnen. Nur dass eine
 * davon eine Geheimtür ist, erfahren sie nicht (`playerWalls` in doors.ts).
 */
export type Wall = [number, number, number, number];

/**
 * `secret`: für Spieler eine Wand, bis die SL sie aufdeckt (dann `door`).
 * `window`: Sicht und Licht gehen durch, Bewegung nicht; lässt sich nicht öffnen.
 */
export const DOOR_KINDS = ['door', 'secret', 'window'] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];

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
  /** Verschlossen: nur die SL öffnet sie. Spieler erfahren es erst beim Versuch. */
  locked?: boolean;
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
  /** Art oder Schloss einer Tür ändern (nur SL); `kind: 'door'` deckt eine Geheimtür auf. */
  z.object({
    type: z.literal('door.update'),
    sceneId: id,
    id,
    kind: z.enum(DOOR_KINDS).optional(),
    locked: z.boolean().optional(),
  }),
] as const;

const withDoors = (walls: readonly Wall[], doors: readonly Door[]): Wall[] =>
  doors.length ? [...walls, ...doors.map(doorWall)] : (walls as Wall[]);

/** Strecke einer Tür als Wandstück. */
export const doorWall = (d: Pick<Door, 'x1' | 'y1' | 'x2' | 'y2'>): Wall => [
  d.x1,
  d.y1,
  d.x2,
  d.y2,
];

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
export function wallsFromPolyline(points: number[]): Wall[] {
  const out: Wall[] = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const w: Wall = [points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!];
    if (w[0] !== w[2] || w[1] !== w[3]) out.push(w);
  }
  return out;
}

const EPS = 1e-4;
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

/** Liegt die Strecke (grob) im Kreis um den Ursprung? */
function near(ox: number, oy: number, r: number, w: Wall): boolean {
  const [x1, y1, x2, y2] = w;
  const sx = x2 - x1;
  const sy = y2 - y1;
  const len2 = sx * sx + sy * sy;
  const t = len2 ? Math.max(0, Math.min(1, ((ox - x1) * sx + (oy - y1) * sy) / len2)) : 0;
  return Math.hypot(x1 + t * sx - ox, y1 + t * sy - oy) <= r;
}

/**
 * Sichtbereich ab einem Punkt bis zum Radius, begrenzt durch Wände (Strahlen zu allen Wandecken).
 * Ergebnis: Polygon [x, y, x, y, …] im Uhrzeigersinn nach Winkel sortiert.
 */
export function visibilityPolygon(
  ox: number,
  oy: number,
  radius: number,
  walls: readonly Wall[],
  circleSteps = 48,
): number[] {
  const relevant = walls.filter((w) => near(ox, oy, radius, w));
  const angles: number[] = [];
  for (let i = 0; i < circleSteps; i++) angles.push((i / circleSteps) * Math.PI * 2 - Math.PI);
  for (const w of relevant) {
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
    for (const w of relevant) t = Math.min(t, rayHit(ox, oy, dx, dy, w));
    out.push(ox + dx * t, oy + dy * t);
  }
  return out;
}

/**
 * Kreuzt oder berührt der Weg (x1,y1)→(x2,y2) eine Wand oder geschlossene Tür? Wer genau auf
 * der Wand startet (z. B. in einer eben geschlossenen Tür), darf sich wegbewegen.
 */
export function crossesWall(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  walls: readonly Wall[],
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return false;
  return walls.some(([wx1, wy1, wx2, wy2]) => {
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

/** Schneidet irgendeine Teilstrecke des Pfads eine Wand? */
export function pathCrossesWall(
  points: readonly { x: number; y: number }[],
  walls: readonly Wall[],
): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (crossesWall(a.x, a.y, b.x, b.y, walls)) return true;
  }
  return false;
}
