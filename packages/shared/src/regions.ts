import { z } from 'zod';
import { handShape } from './hand-schema';
import { damageTypeSchema, type DamageType } from './damage';
import { pointInPolygon } from './fog';
import { HEIGHT_MAX } from './height';
import { leverSchema, type LeverTarget } from './lever-target';
import {
  SAVE_ABILITIES,
  SAVE_CONDITIONS,
  SAVE_MAX_ROUNDS,
  type SaveAbility,
  type SaveEffect,
} from './save';
import { doorDcSchema } from './walls';

/**
 * Regionen: Bereiche auf der Karte mit Wirkung (wie Foundry Regions). Die SL zeichnet sie;
 * der Server wertet sie bei jeder Bewegung aus (schwieriges Gelände, Falle, Teleport), der
 * Client spielt Ton-Zonen ab. Durch eine Öffnung sieht man das Stockwerk darunter (openings.ts),
 * von einer Erhöhung stürzt man (ledges.ts), eine Druckplatte schaltet wie ein Hebel (levers.ts).
 */

export const REGION_EFFECTS = [
  'difficult',
  'trap',
  'plate',
  'teleport',
  'opening',
  'ledge',
  'sound',
] as const;
export type RegionEffect = (typeof REGION_EFFECTS)[number];

export const REGIONS_MAX = 100;
/** Ecken je Region. */
export const REGION_MAX_POINTS = 100;
export const REGION_NAME_MAX = 60;

/** Falle; Zustand, Dauer und Wiederholung bei Misserfolg wie bei einem Zauber. */
export interface RegionTrap extends SaveEffect {
  ability: SaveAbility;
  dc: number;
  /** Halber Schaden bei gelungener Rettung. */
  half: boolean;
  /** Schaden bei Misserfolg, z. B. „2d10“; leer = kein Schaden. */
  damage: string;
  damageType: DamageType | null;
  /** Nur einmal auslösen (danach entschärft). */
  once: boolean;
  /** Wiederkehrend: trifft im Kampf auch zu Zugbeginn, wer darin steht (höchstens einmal je Zug). */
  everyTurn?: boolean;
  /** Server zieht den Schaden nach dem Rettungswurf selbst ab. */
  auto?: boolean;
  /** Scharf: löst beim Betreten aus. */
  armed: boolean;
  /** SG, um die verborgene Falle durch Suchen zu finden (fehlt = nur die SL deckt sie auf). */
  findDc?: number;
  /** SG, um die gefundene Falle zu entschärfen (fehlt = geht nicht). */
  disarmDc?: number;
}

/** Verborgene Fallgrube: bricht unter der ersten Figur auf, die den Bereich betritt. */
export interface RegionPit {
  ability: SaveAbility;
  /** Rettungswurf am Rand; Erfolg = die Figur bleibt davor stehen. */
  dc: number;
  /** SG, um sie durch Suchen zu finden. */
  findDc?: number;
}

export interface Region {
  id: string;
  name: string;
  /** Polygon [x0, y0, x1, y1, …] in Kartenpixeln. */
  points: number[];
  effect: RegionEffect;
  /** Spieler sehen den Bereich auf der Karte (Fallen meist verborgen). */
  visible: boolean;
  /** Falle; Spieler sehen null. */
  trap: RegionTrap | null;
  /** Teleport/Treppe/Übergang: Ziel-Region dieser oder einer anderen Szene; Spieler sehen null. */
  targetId: string | null;
  /** Teleport: nimmt außerhalb des Kampfes alle Figuren der Gruppe mit; Spieler erfahren es nicht. */
  group?: boolean;
  /** Öffnung: Fallhöhe in Feldern (fehlt = niemand fällt hinein); Spieler erfahren sie nicht. */
  fall?: number;
  /** Öffnung: solange verborgen eine Fallgrube; Spieler erfahren es nicht. */
  pit?: RegionPit;
  /** Erhöhung (Mauer, Balkon, Dach): Höhe der Oberseite in Feldern. */
  top?: number;
  /** Druckplatte: was sie umschaltet, wenn jemand darauf tritt; Spieler erfahren es nicht. */
  lever?: LeverTarget[];
  /** Druckplatte: nur einmal, danach ruht sie; Spieler erfahren es nicht. */
  once?: boolean;
  /** Ausgeschaltet (Hebel oder SL): wirkt nicht, Spieler sehen sie nicht. Fallen nutzen `armed`. */
  off?: boolean;
  /** Nur für Spieler: Diese gefundene Falle lässt sich entschärfen. */
  disarm?: true;
  /** Ton-Zone: Audio-Datei und Lautstärke (0–1). */
  soundId: string | null;
  volume: number;
}

export const DEFAULT_TRAP: RegionTrap = {
  ability: 'dex',
  dc: 13,
  half: true,
  damage: '2d10',
  damageType: 'piercing',
  once: true,
  armed: true,
  findDc: 13,
  disarmDc: 13,
};

export const DEFAULT_PIT: RegionPit = { ability: 'dex', dc: 13, findDc: 13 };

const COORD_MAX = 100_000;
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const id = z.string().min(1).max(64);

/** Niedrigste Erhöhung (Felder); darunter ist es ebener Boden. */
export const LEDGE_TOP_MIN = 0.5;

export const regionTrapSchema = z.object({
  ability: z.enum(SAVE_ABILITIES),
  dc: z.number().int().min(1).max(40),
  half: z.boolean(),
  damage: z.string().trim().max(60),
  damageType: damageTypeSchema.nullable(),
  once: z.boolean(),
  everyTurn: z.boolean().optional(),
  auto: z.boolean().optional(),
  condition: z.enum(SAVE_CONDITIONS).optional(),
  rounds: z.number().int().min(1).max(SAVE_MAX_ROUNDS).optional(),
  repeat: z.boolean().optional(),
  armed: z.boolean(),
  findDc: doorDcSchema.optional(),
  disarmDc: doorDcSchema.optional(),
});

const regionPitSchema = z.object({
  ability: z.enum(SAVE_ABILITIES),
  dc: doorDcSchema,
  findDc: doorDcSchema.optional(),
});

export const regionSchema = z.object({
  /** Fehlt = neue Region (Server vergibt die ID). */
  id: id.optional(),
  name: z.string().trim().max(REGION_NAME_MAX),
  points: z
    .array(coord)
    .min(6)
    .max(REGION_MAX_POINTS * 2)
    .refine((p) => p.length % 2 === 0),
  effect: z.enum(REGION_EFFECTS),
  visible: z.boolean(),
  trap: regionTrapSchema.nullable(),
  targetId: id.nullable(),
  group: z.boolean().optional(),
  fall: z.number().finite().min(0).max(HEIGHT_MAX).optional(),
  pit: regionPitSchema.optional(),
  top: z.number().finite().min(LEDGE_TOP_MIN).max(HEIGHT_MAX).optional(),
  lever: leverSchema.optional(),
  once: z.boolean().optional(),
  off: z.boolean().optional(),
  soundId: id.nullable(),
  volume: z.number().min(0).max(1),
});
export type RegionInput = z.infer<typeof regionSchema>;

export const regionMessages = [
  /** Region anlegen oder ersetzen (nur SL). */
  z.object({ type: z.literal('region.save'), sceneId: id, region: regionSchema }),
  z.object({ type: z.literal('region.remove'), sceneId: id, id }),
  /** Gefundene Falle mit einer eigenen Figur daneben entschärfen (nur Spieler). */
  z.object({
    type: z.literal('trap.disarm'),
    sceneId: id,
    id,
    tokenId: id,
    advantage: z.enum(['normal', 'advantage', 'disadvantage']).optional(),
    ...handShape,
  }),
] as const;

/** Neue Region aus einer gezeichneten Form (Voreinstellung: schwieriges Gelände, sichtbar). */
export function newRegionInput(points: number[], name: string): RegionInput {
  return {
    name,
    points,
    effect: 'difficult',
    visible: true,
    trap: null,
    targetId: null,
    soundId: null,
    volume: 0.8,
  };
}

/** Wirkt die Region gerade? */
export const isActive = (r: Pick<Region, 'off'>): boolean => r.off !== true;

/** Gefundene, noch scharfe Falle, für die die SL das Entschärfen erlaubt. */
export const canDisarm = (r: Region): boolean =>
  r.effect === 'trap' && r.visible && !!r.trap?.armed && r.trap.disarmDc !== undefined;

/** Was Spieler von einer Region erfahren (ohne Fallenwerte, Ziele, Fallhöhe und Fallgrube). */
export function publicRegion(region: Region): Region {
  const { group: _group, fall: _fall, pit: _pit, disarm: _disarm, ...rest } = region;
  const { lever: _lever, once: _once, ...r } = rest;
  return { ...r, trap: null, targetId: null, ...(canDisarm(region) ? { disarm: true } : {}) };
}

/** Regionen für Spieler: wirksame sichtbare und Ton-Zonen (die spielt ihr Gerät ab). */
export function playerRegions(regions: readonly Region[]): Region[] {
  return regions
    .filter((r) => isActive(r) && (r.visible || r.effect === 'sound'))
    .map(publicRegion);
}

export function inRegion(r: Pick<Region, 'points'>, x: number, y: number): boolean {
  return pointInPolygon(r.points, x, y);
}

/** Mitte der Region (Mittelwert der Ecken; Ziel beim Teleport). */
export function regionCenter(r: Pick<Region, 'points'>): { x: number; y: number } {
  const n = r.points.length / 2;
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    x += r.points[2 * i]!;
    y += r.points[2 * i + 1]!;
  }
  const c = { x: Math.round(x / n), y: Math.round(y / n) };
  if (inRegion(r, c.x, c.y)) return c;
  // Nicht-konvexe Form: erste Ecke leicht nach innen.
  return { x: r.points[0]!, y: r.points[1]! };
}

type Point = { x: number; y: number };

/** So viele Felder um die Mitte werden nach einem freien Platz abgesucht. */
const SPOT_RADIUS = 5;
/** Anteil, ab dem sich zwei Figuren nicht mehr als überlappend zählen (Rundung, krumme Raster). */
const SPOT_TOLERANCE = 0.95;

/** Nächstes freies Feld um `center`, das `allowed` erfüllt (zuerst die Stelle selbst); sonst null. */
export function freeSpot(
  center: Point,
  gridSize: number,
  size: number,
  others: readonly (Point & { size: number })[],
  allowed: (p: Point) => boolean,
): Point | null {
  const steps = Array.from({ length: 2 * SPOT_RADIUS + 1 }, (_, i) => i - SPOT_RADIUS);
  const spots = steps
    .flatMap((i) => steps.map((j) => ({ i, j, dist: Math.hypot(i, j) })))
    .sort((a, b) => a.dist - b.dist)
    .map(({ i, j }) => ({
      x: Math.round(center.x + i * gridSize),
      y: Math.round(center.y + j * gridSize),
    }));
  const free = (p: Point) =>
    others.every(
      (o) =>
        Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y)) >=
        ((o.size + size) / 2) * gridSize * SPOT_TOLERANCE,
    );
  return spots.find((p) => free(p) && allowed(p)) ?? null;
}

/**
 * Ankunft in einer Region: Mitte oder, wenn dort schon jemand steht, das nächste freie Feld
 * innerhalb der Region (sonst stünde eine ganze Gruppe aufeinander). `reachable` schließt Plätze
 * hinter Wänden oder außerhalb der Karte aus. Ist die Region voll (schmale Treppe), geht es auf
 * das nächste freie Feld daneben, das `beside` erlaubt; ohne ein solches in die Mitte.
 * `snap` rückt die Mitte auf ein Feld (bei zwei Feldern Breite läge sie auf der Linie dazwischen).
 */
export function arrivalSpot(
  r: Pick<Region, 'points'>,
  gridSize: number,
  size: number,
  others: readonly (Point & { size: number })[],
  reachable: (from: Point, to: Point) => boolean = () => true,
  beside: (p: Point) => boolean = () => false,
  snap: (p: Point) => Point = (p) => p,
): Point {
  const middle = regionCenter(r);
  const snapped = snap(middle);
  const center = inRegion(r, snapped.x, snapped.y) && reachable(middle, snapped) ? snapped : middle;
  const spot = (allowed: (p: Point) => boolean) =>
    freeSpot(center, gridSize, size, others, (p) => allowed(p) && reachable(center, p));
  return spot((p) => inRegion(r, p.x, p.y)) ?? spot(beside) ?? center;
}

/** Höchstzahl Abtastschritte je Teilstrecke (begrenzt die Arbeit bei riesigen Wegen). */
const MAX_STEPS = 400;

/** Liegt die Region (grob, Umriss-Rechteck) im Bereich des Weges? */
export function nearPath(r: Pick<Region, 'points'>, path: readonly Point[]): boolean {
  const xs = path.map((p) => p.x);
  const ys = path.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  for (let i = 0; i < r.points.length; i += 2) {
    const x = r.points[i]!;
    const y = r.points[i + 1]!;
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) return true;
  }
  const rx = r.points.filter((_, i) => i % 2 === 0);
  const ry = r.points.filter((_, i) => i % 2 === 1);
  return !(
    Math.max(...rx) < minX ||
    Math.min(...rx) > maxX ||
    Math.max(...ry) < minY ||
    Math.min(...ry) > maxY
  );
}

/** Abtastpunkte auf dem Weg (Mitten kleiner Teilstücke, höchstens ein Viertelfeld lang). */
export function samples(path: readonly Point[], gridSize: number): { p: Point; len: number }[] {
  const out: { p: Point; len: number }[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(len / (gridSize / 4))));
    for (let k = 0; k < steps; k++) {
      const f = (k + 0.5) / steps;
      out.push({ p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, len: len / steps });
    }
  }
  return out;
}

/**
 * Anteil des Weges (0–1) in schwierigem Gelände, wie 5e gezählt: Jede Teilstrecke wird in
 * Feldschritte zerlegt; ein Schritt zählt, wenn das betretene Feld (Schrittende) darin liegt.
 */
export function difficultShare(
  regions: readonly Region[],
  path: readonly Point[],
  gridSize: number,
): number {
  const rough = regions.filter((r) => r.effect === 'difficult' && isActive(r) && nearPath(r, path));
  if (rough.length === 0 || path.length < 2) return 0;
  let total = 0;
  let inside = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    // Felder wie bei der Bewegung: Diagonale zählt wie gerade.
    const cells = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / gridSize;
    if (cells === 0) continue;
    const steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(cells - 1e-6)));
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const x = a.x + (b.x - a.x) * f;
      const y = a.y + (b.y - a.y) * f;
      if (rough.some((r) => inRegion(r, x, y))) inside += cells / steps;
    }
    total += cells;
  }
  return total === 0 ? 0 : inside / total;
}

/** Zusätzliche Meter durch schwieriges Gelände für eine Strecke mit `meters` Grundkosten. */
export function difficultExtra(
  regions: readonly Region[],
  path: readonly Point[],
  gridSize: number,
  meters: number,
): number {
  const share = difficultShare(regions, path, gridSize);
  return Math.round(meters * share * 10) / 10;
}

/**
 * Regionen, die der Weg betritt: Ziel liegt darin (Teleport) bzw. der Weg führt hinein
 * (Falle und Druckplatte, auch im Vorbeigehen), während der Start außerhalb liegt.
 */
export function enteredRegions(
  regions: readonly Region[],
  path: readonly Point[],
  gridSize: number,
): Region[] {
  if (path.length < 2) return [];
  const start = path[0]!;
  const end = path[path.length - 1]!;
  const near = regions.filter((r) => isActive(r) && nearPath(r, path));
  if (near.length === 0) return [];
  const parts = samples(path, gridSize).map((x) => x.p);
  return near.filter((r) => {
    if (inRegion(r, start.x, start.y)) return false;
    if (r.effect === 'trap' || r.effect === 'plate')
      return inRegion(r, end.x, end.y) || parts.some((p) => inRegion(r, p.x, p.y));
    return inRegion(r, end.x, end.y);
  });
}
