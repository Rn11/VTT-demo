import type { Edition } from './edition';
import { z } from 'zod';
import {
  AREA_AIRS,
  AREA_SHAPES,
  AREA_WIDTH_MAX,
  AREA_WIDTH_MIN,
  HEAT_SIDES,
  cellOffsets,
  circlePieces,
  crossesCircle,
  heatCircle,
  inCircle,
  isWallShape,
  nearestInWall,
  samplePoints,
  shapeCircle,
  shapeHeight,
  type AreaAir,
  type AreaGeometry,
  type AreaHeat,
  type AreaShape,
  type Circle,
} from './area-shapes';
import { spreadPieces } from './area-spread';
import { spellBaseName } from './buffs';
import { damageTypeSchema, type DamageType } from './damage';
import { isRevealed } from './fog';
import { heightOf, radiusAtHeight, type Elevated } from './height';
import { measure } from './measure';
import type { Region } from './regions';
import {
  SAVE_ABILITIES,
  SAVE_CONDITIONS,
  SAVE_MAX_ROUNDS,
  type SaveAbility,
  type SaveCondition,
} from './save';
import type { Fog, Scene, Token } from './types';
import {
  crossesWall,
  distanceToSegment,
  movementWalls,
  sightPiece,
  wallsAbove,
  type SightPiece,
  type Wall,
} from './walls';

/**
 * Bleibende Zauberflächen (Wolke des Todes, Netz) und Auren (Geistige Wächter, Aura des
 * Schutzes). Flächen liegen an der Szene (`Scene.areas`), Auren an der Figur (`Token.areas`)
 * und wandern mit ihr. Der Server löst ihre Wirkung aus, wenn eine betroffene Figur ihren Zug
 * darin beginnt (bzw. beendet, `trigger`) oder sie betritt (je Figur und Zug einmal), und lässt sie mit Konzentration
 * oder Dauer enden.
 */

export const AREAS_MAX = 50;
/** Höchstzahl Flächen und Auren eines Spielers je Szene bzw. Figur. */
export const AREAS_PER_PLAYER = 5;
export const AREA_CELLS_MIN = 0.5;
export const AREA_CELLS_MAX = 40;
export const AREA_MAX_ROUNDS = 14_400;
export const AREA_DEFAULT_COLOR = '#b48cff';

/** Wen die Wirkung trifft, vom Wirker aus gesehen. */
export const AREA_AFFECTS = ['all', 'foes', 'allies'] as const;
export type AreaAffects = (typeof AREA_AFFECTS)[number];

/** Spielergruppe oder Spielleitung (Monster, NSC). */
export type Side = 'party' | 'gm';

/** Wann die Wirkung eine Figur trifft, die schon darin steht; Betreten zählt immer. */
export const AREA_TRIGGERS = ['start', 'end'] as const;
export type AreaTrigger = (typeof AREA_TRIGGERS)[number];

/**
 * Bewegung einer Fläche: `action` = der Wirker versetzt sie in seinem Zug per Aktion (Mondstrahl),
 * `step` = einmal je Zug mit seiner eigenen Bewegung, ohne Aktion (Geisterrudel),
 * `drift` = sie wandert zu Beginn seines Zugs von ihm weg (Wolke des Todes).
 */
export const AREA_MOTIONS = ['action', 'step', 'drift'] as const;
export type AreaMotionKind = (typeof AREA_MOTIONS)[number];
export interface AreaMotion {
  kind: AreaMotionKind;
  /** Höchstens so viele Felder (`action`, `step`) bzw. genau so viele (`drift`). */
  cells: number;
}

/** Rettungswurf mit Schaden und/oder Zustand. */
export interface AreaEffect {
  ability: SaveAbility;
  dc: number;
  half: boolean;
  damage?: string;
  damageType?: DamageType;
  condition?: SaveCondition;
  rounds?: number;
  repeat?: boolean;
  /** Fehlt = Zugbeginn. */
  trigger?: AreaTrigger;
}

/** Form, Lage und Maße aus `AreaGeometry`; bei Auren (immer Kreise) zählt die Figur statt x/y. */
export interface SpellArea extends AreaGeometry {
  id: string;
  name: string;
  color: string;
  affects: AreaAffects;
  side: Side;
  /** Schwieriges Gelände für Betroffene. */
  difficult: boolean;
  /** Aura des Schutzes: CH-Modifikator des Trägers auf Rettungswürfe Verbündeter. */
  protect: boolean;
  /** Wirkung zu Zugbeginn oder Zugende und beim Betreten; Spieler sehen null. */
  effect: AreaEffect | null;
  /** Undurchsichtig (Nebelwolke, Feuerwand): Augen sehen weder hinein noch hindurch (obscure.ts). */
  obscures?: boolean;
  /** Hitzeseite einer Wand: trifft zum Auslöser auch daneben, Betreten zählt dort nicht. */
  heat?: AreaHeat;
  /** Fehlt = bleibt liegen; Spieler sehen sie nur bei Flächen von Spielern. */
  motion?: AreaMotion;
  /** Verbleibende Runden (zählen zu Beginn des Wirker-Zugs); null = unbegrenzt. */
  rounds: number | null;
  /** 'gm' oder Spieler-ID (Spieler entfernen nur eigene). */
  authorId: string;
  /** Bogen- bzw. Figuren-ID des Wirkers; Spieler sehen ihn nur bei Flächen von Spielern. */
  caster: string | null;
  /** Protokollnachricht des Wirkens (Schlüssel der Konzentration); Spieler sehen ''. */
  castId: string;
  /** Verdeckt gewirkt: nur die SL sieht die Fläche. */
  hidden: boolean;
}

const id = z.string().min(1).max(64);
const coord = z.number().finite().min(-100_000).max(100_000);

export const areaEffectSchema = z.object({
  ability: z.enum(SAVE_ABILITIES),
  dc: z.number().int().min(1).max(40),
  half: z.boolean(),
  damage: z.string().trim().min(1).max(200).optional(),
  damageType: damageTypeSchema.optional(),
  condition: z.enum(SAVE_CONDITIONS).optional(),
  rounds: z.number().int().min(1).max(SAVE_MAX_ROUNDS).optional(),
  repeat: z.boolean().optional(),
  trigger: z.enum(AREA_TRIGGERS).optional(),
});

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const motionSchema = z.object({
  kind: z.enum(AREA_MOTIONS),
  cells: z.number().int().min(1).max(AREA_CELLS_MAX),
});

const heatSchema = z.object({
  side: z.enum(HEAT_SIDES),
  cells: z.number().min(AREA_WIDTH_MIN).max(AREA_WIDTH_MAX),
});

/** Gespeicherte Fläche bzw. Aura aus einer Exportdatei; `satisfies` verlangt jedes Feld von `SpellArea`. */
export const spellAreaSchema: z.ZodType<SpellArea> = z.object({
  id,
  name: z.string().trim().min(1).max(120),
  x: coord,
  y: coord,
  cells: z.number().min(AREA_CELLS_MIN).max(AREA_CELLS_MAX),
  shape: z.enum(AREA_SHAPES).optional(),
  angle: z.number().min(-360).max(360).optional(),
  width: z.number().min(AREA_WIDTH_MIN).max(AREA_WIDTH_MAX).optional(),
  color,
  affects: z.enum(AREA_AFFECTS),
  side: z.enum(['party', 'gm']),
  difficult: z.boolean(),
  protect: z.boolean(),
  effect: areaEffectSchema.nullable(),
  obscures: z.boolean().optional(),
  heat: heatSchema.optional(),
  air: z.enum(AREA_AIRS).optional(),
  motion: motionSchema.optional(),
  rounds: z.number().int().min(1).max(AREA_MAX_ROUNDS).nullable(),
  authorId: id,
  caster: id.nullable(),
  castId: z.string().max(64),
  hidden: z.boolean(),
} satisfies Record<keyof SpellArea, z.ZodType>);

/** Gemeinsame Felder beim Wirken (ohne Verbrauch, den protocol.ts ergänzt). */
export const areaCastShape = {
  type: z.literal('area.cast'),
  label: z.string().trim().min(1).max(120),
  /** Wirker: eigener Bogen, für die SL auch eine Figur. */
  as: id,
  /** Stelle der Fläche; fehlt = Aura um die Figur des Wirkers. */
  at: z.object({ x: coord, y: coord }).optional(),
  cells: z.number().min(AREA_CELLS_MIN).max(AREA_CELLS_MAX),
  /** Form (fehlt = Kreis), Richtung und Linienbreite; Auren sind immer Kreise. */
  shape: z.enum(AREA_SHAPES).optional(),
  angle: z.number().min(-360).max(360).optional(),
  width: z.number().min(AREA_WIDTH_MIN).max(AREA_WIDTH_MAX).optional(),
  color: color.optional(),
  affects: z.enum(AREA_AFFECTS),
  difficult: z.boolean().optional(),
  protect: z.boolean().optional(),
  effect: areaEffectSchema.nullable(),
  /** Nur für Flächen: Sichtsperre, Wolke/Wind, Hitzeseite einer Wand und Bewegung (Auren wandern mit ihrer Figur). */
  obscures: z.boolean().optional(),
  heat: heatSchema.optional(),
  air: z.enum(AREA_AIRS).optional(),
  motion: motionSchema.optional(),
  rounds: z.number().int().min(1).max(AREA_MAX_ROUNDS).nullable(),
  concentration: z.boolean().optional(),
  hidden: z.boolean().optional(),
};

export const areaRemoveMessage = z.object({ type: z.literal('area.remove'), id });
/** Fläche versetzen: Wirker im eigenen Zug (kostet die Aktion), die SL jede und beliebig weit. */
export const areaMoveMessage = z.object({
  type: z.literal('area.move'),
  id,
  at: z.object({ x: coord, y: coord }),
});

/** Wind der SL (offenes Tor, Wetter): löst alle Wolken der Szene auf. */
export const areaWindMessage = z.object({ type: z.literal('area.wind'), sceneId: id });

/** Voreinstellung zu einem bekannten Zauber bzw. Merkmal. */
export interface AreaPreset {
  aura: boolean;
  shape?: AreaShape;
  cells: number;
  affects: AreaAffects;
  rounds: number | null;
  concentration: boolean;
  color: string;
  difficult?: boolean;
  protect?: boolean;
  /** Kostet keine Aktion (dauerhaftes Merkmal). */
  passive?: boolean;
  level?: number;
  /** Trifft nur beim Erscheinen (normaler Rettungswurf), nicht beim Betreten. */
  onceOnly?: boolean;
  trigger?: AreaTrigger;
  motion?: AreaMotion;
  obscures?: boolean;
  air?: AreaAir;
  /** Breite einer Linie in Feldern (fehlt = 1). */
  width?: number;
  /** Tiefe der Hitzeseite in Feldern. */
  heat?: number;
  /** Radius als Ringwand. */
  ring?: number;
  /** Zusätzliche Felder je höherem Grad. */
  cellsPerSlot?: number;
  save?: { ability: SaveAbility; half: boolean; condition?: SaveCondition };
  damage?: { count: number; sides: number; type: DamageType };
  name: RegExp;
}

export const AREA_PRESETS = {
  spiritGuardians: {
    aura: true,
    cells: 3,
    affects: 'foes',
    rounds: 100,
    concentration: true,
    color: '#f2d675',
    difficult: true,
    level: 3,
    save: { ability: 'wis', half: true },
    damage: { count: 3, sides: 8, type: 'radiant' },
    name: /^(geistige wächter|geisterwächter|schutzgeister|spirit guardians)$/,
  },
  cloudkill: {
    aura: false,
    cells: 4,
    affects: 'all',
    rounds: 100,
    concentration: true,
    color: '#9bbf3f',
    level: 5,
    save: { ability: 'con', half: true },
    damage: { count: 5, sides: 8, type: 'poison' },
    motion: { kind: 'drift', cells: 2 },
    obscures: true,
    air: 'cloud',
    name: /^(wolke des todes|todeswolke|cloudkill)$/,
  },
  web: {
    aura: false,
    shape: 'cube',
    cells: 4,
    affects: 'all',
    rounds: 600,
    concentration: true,
    color: '#d9d9d9',
    difficult: true,
    level: 2,
    save: { ability: 'dex', half: false, condition: 'restrained' },
    name: /^(netz|spinnennetz|web)$/,
  },
  moonbeam: {
    aura: false,
    cells: 1,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#a9c8ff',
    level: 2,
    save: { ability: 'con', half: true },
    damage: { count: 2, sides: 10, type: 'radiant' },
    motion: { kind: 'action', cells: 12 },
    name: /^(mondstrahl|moonbeam)$/,
  },
  wallOfFire: {
    aura: false,
    shape: 'line',
    cells: 12,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#ff7a33',
    level: 4,
    save: { ability: 'dex', half: true },
    damage: { count: 5, sides: 8, type: 'fire' },
    trigger: 'end',
    obscures: true,
    heat: 2,
    ring: 2,
    name: /^(feuerwand|flammenwand|wall of fire)$/,
  },
  windWall: {
    aura: false,
    shape: 'line',
    cells: 10,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#bfe3ea',
    level: 3,
    onceOnly: true,
    air: 'wind',
    name: /^(windwand|wind wall)$/,
  },
  gustOfWind: {
    aura: false,
    shape: 'line',
    cells: 12,
    width: 2,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#bfe3ea',
    level: 2,
    air: 'wind',
    save: { ability: 'str', half: false },
    name: /^(windstoß|gust of wind)$/,
  },
  bladeBarrier: {
    aura: false,
    shape: 'line',
    cells: 20,
    affects: 'all',
    rounds: 100,
    concentration: true,
    color: '#c9ced6',
    difficult: true,
    level: 6,
    save: { ability: 'dex', half: true },
    damage: { count: 6, sides: 10, type: 'slashing' },
    ring: 6,
    name: /^(klingenbarriere|klingenwand|blade barrier)$/,
  },
  fogCloud: {
    aura: false,
    cells: 4,
    affects: 'all',
    rounds: 600,
    concentration: true,
    color: '#c3ccd6',
    level: 1,
    obscures: true,
    cellsPerSlot: 4,
    air: 'cloud',
    name: /^(nebelwolke|fog cloud)$/,
  },
  stinkingCloud: {
    aura: false,
    cells: 4,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#b5b04a',
    level: 3,
    obscures: true,
    air: 'cloud',
    save: { ability: 'con', half: false },
    name: /^(stinkende wolke|stinking cloud)$/,
  },
  incendiaryCloud: {
    aura: false,
    cells: 4,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#d9632f',
    level: 8,
    save: { ability: 'dex', half: true },
    damage: { count: 10, sides: 8, type: 'fire' },
    trigger: 'end',
    motion: { kind: 'drift', cells: 2 },
    obscures: true,
    air: 'cloud',
    name: /^(flammende wolke|incendiary cloud)$/,
  },
  sleetStorm: {
    aura: false,
    cells: 8,
    affects: 'all',
    rounds: 10,
    concentration: true,
    color: '#cfe6f2',
    difficult: true,
    level: 3,
    obscures: true,
    save: { ability: 'dex', half: false, condition: 'prone' },
    name: /^(schneesturm|graupelsturm|sleet storm)$/,
  },
  /** Nur 2024 (AREA_ONLY): Rudel 3 m groß, dazu 3 m Umkreis; 2014 setzt der Zauber Tiere. */
  conjureAnimals: {
    aura: false,
    cells: 3,
    affects: 'foes',
    rounds: 100,
    concentration: true,
    color: '#8fc9a3',
    level: 3,
    save: { ability: 'dex', half: false },
    damage: { count: 3, sides: 10, type: 'slashing' },
    trigger: 'end',
    motion: { kind: 'step', cells: 6 },
    name: /^(tiere beschwören|tiere herbeirufen|conjure animals)$/,
  },
  protection: {
    aura: true,
    cells: 2,
    affects: 'allies',
    rounds: null,
    concentration: false,
    color: '#ffe9a8',
    protect: true,
    passive: true,
    name: /^(aura des schutzes|schutzaura|aura of protection)$/,
  },
} as const satisfies Record<string, AreaPreset>;

type AreaKey = keyof typeof AREA_PRESETS;
/** Abweichungen je Regelstand; `AREA_PRESETS` gilt für 2014. */
const AREA_CHANGES: Record<Edition, Partial<Record<AreaKey, Partial<AreaPreset>>>> = {
  '2014': {},
  '2024': {
    spiritGuardians: { trigger: 'end' },
    cloudkill: { trigger: 'end' },
    moonbeam: { trigger: 'end' },
    bladeBarrier: { trigger: 'end', damage: { count: 6, sides: 10, type: 'force' } },
    sleetStorm: { cells: 4 },
  },
};

/** Voreinstellungen, die es nur in einem Regelstand gibt. */
const AREA_ONLY: Partial<Record<AreaKey, Edition>> = { conjureAnimals: '2024' };

/** Voreinstellung zu einem Zaubernamen („Netz (Grad 3)“ → Netz), sonst null. */
export function areaForSpell(edition: Edition, name: string): AreaPreset | null {
  const n = spellBaseName(name);
  const presets = Object.entries(AREA_PRESETS) as [AreaKey, AreaPreset][];
  const hit = presets.find(([, p]) => p.name.test(n));
  if (!hit) return null;
  const [key, preset] = hit;
  if ((AREA_ONLY[key] ?? edition) !== edition) return null;
  return { ...preset, ...AREA_CHANGES[edition][key] };
}

/** Schaden der Voreinstellung auf Platz `slot` (ein Würfel je höherem Grad). */
export function areaPresetDamage(p: AreaPreset, slot?: number | null): string | undefined {
  if (!p.damage) return undefined;
  const extra = Math.max(0, (slot ?? 0) - (p.level ?? 0));
  return `${p.damage.count + extra}d${p.damage.sides}`;
}

/** Größe der Voreinstellung auf Platz `slot` (Nebelwolke wächst je höherem Grad). */
export function areaPresetCells(p: AreaPreset, slot?: number | null): number {
  const extra = Math.max(0, (slot ?? 0) - (p.level ?? 0)) * (p.cellsPerSlot ?? 0);
  return Math.min(AREA_CELLS_MAX, p.cells + extra);
}

type WalledScene = Pick<Scene, 'gridSize'> & Partial<Pick<Scene, 'walls' | 'doors'>>;

/** Spielraum, damit der Umriss der Fläche und nicht der Sichtkreis den Rand bestimmt. */
const CLIP_SLACK = 1.1;

/**
 * Lage einer festen Fläche samt Wänden: Wolken, Würfel und Kegel breiten sich von ihrem Ausgangspunkt
 * nur so weit aus, wie keine Wand, geschlossene Tür oder kein Fenster im Weg ist. Wände, die niedriger
 * sind als die Fläche, halten sie nicht auf; Zauberwände stehen, wo sie gesetzt wurden. Wolken
 * (`air`) ziehen dabei um Ecken, Wind in Linien endet an der ersten Wand; Ringe begrenzt nichts.
 */
export function fixedCircle(a: AreaGeometry, scene: WalledScene): Circle {
  if (a.shape === 'ring' || (a.shape === 'line' && !a.air)) return shapeCircle(a, scene.gridSize);
  const { gridSize, walls, doors } = scene;
  const known = circleCache.get(a);
  if (known && known.gridSize === gridSize && known.walls === walls && known.doors === doors)
    return known.circle;
  const circle = clippedCircle(a, scene);
  circleCache.set(a, { gridSize, walls, doors, circle });
  return circle;
}

/** Die Karte fragt bei jeder Änderung nach: Neu gerechnet wird nur bei neuer Fläche oder neuen Wänden. */
const circleCache = new WeakMap<AreaGeometry, WalledScene & { circle: Circle }>();

function clippedCircle(a: AreaGeometry, scene: WalledScene): Circle {
  const c = shapeCircle(a, scene.gridSize);
  const all = movementWalls(scene.walls ?? [], scene.doors ?? []);
  const reach = (Math.hypot(c.x - a.x, c.y - a.y) + c.r) * CLIP_SLACK;
  // Eine Wand genau durch den Ausgangspunkt zählt nicht: Es gibt keine Seite, auf der die Fläche bliebe.
  const walls = wallsAbove(all, shapeHeight(a)).filter((w) => {
    const d = distanceToSegment(a.x, a.y, w);
    return d <= reach && d >= 1;
  });
  if (!walls.length) return c;
  if (a.air === 'cloud') return { ...c, clip: cloudPieces(a, reach, walls, scene.gridSize) };
  return {
    ...c,
    clip: [sightPiece(a, reach, walls)],
  };
}

/** Der Server liest Szenen immer neu ein: gleiche Wolke und gleiche Wände nur einmal rechnen. */
const cloudCache = new Map<string, SightPiece[]>();
const CLOUD_CACHE_MAX = 128;

function cloudPieces(
  a: AreaGeometry,
  slackReach: number,
  walls: readonly Wall[],
  gridSize: number,
): SightPiece[] {
  // Form und Maße gehören dazu: An den Teilflächen hängen Prüfpunkte dieser Fläche (`rimAndCore`).
  const key = JSON.stringify([a.x, a.y, a.shape, a.cells, a.angle, a.width, gridSize, walls]);
  const known = cloudCache.get(key);
  if (known) {
    // Zuletzt Gebrauchtes nach hinten: Die Vorschau beim Setzen verdrängt liegende Wolken nicht.
    cloudCache.delete(key);
    cloudCache.set(key, known);
    return known;
  }
  const pieces = spreadPieces(a, slackReach / CLIP_SLACK, CLIP_SLACK, walls, gridSize);
  if (cloudCache.size >= CLOUD_CACHE_MAX) cloudCache.delete(cloudCache.keys().next().value!);
  cloudCache.set(key, pieces);
  return pieces;
}

/** Abstand der Prüfpunkte (Anteil eines Felds), ob Wind eine Wolke berührt; große Winde gröber. */
const WIND_STEP = 0.25;
const WIND_STEPS_MAX = 40;

/** Wolken, die ein Wind der Szene berührt. */
export function blownClouds(scene: Pick<Scene, 'areas'> & WalledScene): SpellArea[] {
  const areas = scene.areas ?? [];
  const winds = areas.filter((a) => a.air === 'wind');
  if (!winds.length) return [];
  const gusts = winds.map((w) => {
    const c = fixedCircle(w, scene);
    const step = Math.max(scene.gridSize * WIND_STEP, c.r / WIND_STEPS_MAX);
    return { c, spots: samplePoints(c, step) };
  });
  return areas.filter((a) => {
    if (a.air !== 'cloud') return false;
    const c = fixedCircle(a, scene);
    return gusts.some(
      (g) =>
        Math.hypot(g.c.x - c.x, g.c.y - c.y) <= g.c.r + c.r && g.spots.some((p) => inCircle(c, p)),
    );
  });
}

/** Kreis bzw. Umriss einer Fläche ohne Wände; mit Träger (Aura) ein Kreis ab dem Rand der Figur. */
export function areaCircle(
  a: AreaGeometry,
  gridSize: number,
  carrier?: Pick<Token, 'x' | 'y' | 'size'>,
): Circle {
  return carrier
    ? { x: carrier.x, y: carrier.y, r: (a.cells + carrier.size / 2) * gridSize }
    : shapeCircle(a, gridSize);
}

/** Darf der Wirker die Fläche in seinem Zug selbst versetzen? */
export const isMovable = (
  a: Pick<SpellArea, 'motion'>,
): a is { motion: AreaMotion & { kind: 'action' | 'step' } } =>
  a.motion?.kind === 'action' || a.motion?.kind === 'step';

/** Liegt `to` in Reichweite einer Fläche, die ihr Wirker versetzt (gemessen wie das Lineal)? */
export function inMoveRange(
  a: Pick<SpellArea, 'x' | 'y' | 'motion'>,
  to: Point,
  grid: Pick<Scene, 'gridSize' | 'gridType' | 'gridOffsetX' | 'gridOffsetY'>,
): boolean {
  if (!isMovable(a)) return false;
  const offset = { x: grid.gridOffsetX, y: grid.gridOffsetY };
  const { cells } = measure(a.x, a.y, to.x, to.y, grid.gridSize, 1, grid.gridType, offset);
  return cells <= a.motion.cells;
}

/** Neue Stelle einer Fläche, die `cells` Felder vom Wirker weg wandert; genau über ihm bleibt sie. */
export function driftFrom(
  a: AreaGeometry,
  from: Point,
  cells: number,
  gridSize: number,
): { x: number; y: number } {
  // Abstand zur Mitte der Fläche: Kegel und Linie sind an ihrem Anfang verankert.
  const c = shapeCircle(a, gridSize);
  const dx = c.x - from.x;
  const dy = c.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: a.x, y: a.y };
  const k = (cells * gridSize) / len;
  return { x: Math.round(a.x + dx * k), y: Math.round(a.y + dy * k) };
}

/** Weg einer wandernden Fläche: Vor der ersten Wand bleibt ihre Mitte ein halbes Feld entfernt stehen. */
export function stopAtWall(a: AreaGeometry, to: Point, scene: WalledScene): Point {
  const walls = wallsAbove(movementWalls(scene.walls ?? [], scene.doors ?? []), shapeHeight(a));
  const len = Math.hypot(to.x - a.x, to.y - a.y);
  const step = scene.gridSize / 4;
  const at = (d: number): Point => ({
    x: a.x + ((to.x - a.x) * d) / len,
    y: a.y + ((to.y - a.y) * d) / len,
  });
  const free = (d: number) => {
    const p = at(d);
    return !crossesWall(a.x, a.y, p.x, p.y, walls);
  };
  if (len < 1 || free(len + 2 * step)) return to;
  let d = 0;
  while (d + step <= len && free(d + 3 * step)) d += step;
  const p = at(d);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/** Randpunkte, an denen geprüft wird, ob ein Kreis aus dem Nebel ragt. */
const RIM_POINTS = 8;

/** Prüfpunkte je Wolke: Der Nebel wird für jeden Empfänger und jede Änderung neu befragt. */
const coreCache = new WeakMap<object, Point[]>();

function rimAndCore(c: Circle, step: number): Point[] {
  const known = c.clip && coreCache.get(c.clip);
  if (known) return known;
  const points = samplePoints(c, step);
  if (c.clip) coreCache.set(c.clip, points);
  return points;
}

/** Liegt die Mitte oder ein Teil des Randes im aufgedeckten Bereich? */
export function circleRevealed(fog: Fog, c: Circle, gridSize: number): boolean {
  if (!fog.enabled) return true;
  // Eckige, ringförmige und von Wänden begrenzte Flächen: Die Mitte des Umkreises zählt nicht.
  if (c.poly || c.inner !== undefined || c.clip)
    return rimAndCore(c, gridSize / 2).some((p) => isRevealed(fog, p.x, p.y));
  if (isRevealed(fog, c.x, c.y)) return true;
  return Array.from({ length: RIM_POINTS }, (_, i) => (2 * Math.PI * i) / RIM_POINTS).some((a) =>
    isRevealed(fog, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r),
  );
}

/** Fläche oder Aura der Szene samt Lage. */
export interface PlacedArea {
  area: SpellArea;
  circle: Circle;
  /** Streifen auf der Hitzeseite einer Wand. */
  heat?: Circle;
  /** Mauern und Türen, die diese Hitze aufhalten. */
  heatWalls?: readonly Wall[];
  /** Höhe der Mitte in Feldern: Flächen liegen am Boden, Auren schweben mit ihrem Träger. */
  elevation: number;
  /** Träger der Aura; null = feste Fläche. */
  carrierId: string | null;
}

/** Alle Flächen und Auren einer Szene. */
export function placedAreas(
  scene: Pick<Scene, 'id' | 'areas'> & WalledScene,
  tokens: readonly Token[],
): PlacedArea[] {
  const fixed = (scene.areas ?? []).map((area): PlacedArea => {
    const heat = area.heat && heatCircle(area, area.heat, scene.gridSize);
    return {
      area,
      circle: fixedCircle(area, scene),
      ...(heat ? { heat, heatWalls: movementWalls(scene.walls ?? [], scene.doors ?? []) } : {}),
      elevation: 0,
      carrierId: null,
    };
  });
  const auras = tokens
    .filter((t) => t.sceneId === scene.id)
    .flatMap((t) =>
      (t.areas ?? []).map((area) => ({
        area,
        circle: areaCircle(area, scene.gridSize, t),
        elevation: heightOf(t),
        carrierId: t.id,
      })),
    );
  return [...fixed, ...auras];
}

/** Trifft die Fläche diese Figur? Schädliche Auren verschonen ihren Träger. */
export function areaAffects(p: PlacedArea, tokenId: string, side: Side): boolean {
  if (p.carrierId === tokenId && !p.area.protect) return false;
  if (p.area.affects === 'all') return true;
  return (p.area.affects === 'allies') === (p.area.side === side);
}

type Point = { x: number; y: number };

/** Größere Figuren zählen, sobald eines ihrer Felder hineinreicht. */
const reach = (c: Circle, size: number, gridSize: number) =>
  c.r + (Math.max(0, size - 1) / 2) * gridSize + 1e-6;

/** Zählt je Figurenfeld statt nach dem Abstand zur Mitte? */
const byCells = (c: Circle): boolean => !!c.poly || c.inner !== undefined || !!c.clip;

/** Berührt die Mitte eines Figurenfelds auf dem Weg a–b die Fläche? */
const crossesCells = (c: Circle, a: Point, b: Point, size: number, gridSize: number): boolean =>
  cellOffsets(size, gridSize).some((o) =>
    crossesCircle(c, { x: a.x + o.x, y: a.y + o.y }, { x: b.x + o.x, y: b.y + o.y }, gridSize),
  );

/** Steht die Figur in der Fläche (Mittelpunkt, große Figuren ab ihrem Randfeld)? */
export function insideArea(c: Circle, at: Point, size: number, gridSize: number): boolean {
  if (byCells(c))
    return cellOffsets(size, gridSize).some((o) => inCircle(c, { x: at.x + o.x, y: at.y + o.y }));
  return Math.hypot(at.x - c.x, at.y - c.y) <= reach(c, size, gridSize);
}

/** Schnitt der Fläche (Kugel; eckige Formen und Wände gerade nach oben) in Höhe einer Figur; null = sie ist darüber oder darunter. */
export function circleAtHeight(p: PlacedArea, at: Elevated, gridSize: number): Circle | null {
  const gap = Math.abs(p.elevation - heightOf(at));
  if (p.circle.poly || isWallShape(p.area.shape))
    return gap < shapeHeight(p.area) ? p.circle : null;
  const r = radiusAtHeight(p.circle.r, gap, gridSize);
  return r > 0 ? { ...p.circle, r } : null;
}

/** Wie `insideArea`, aber mit Höhe: Wer hoch genug darüber fliegt, steht nicht darin. */
export function reachesToken(
  p: PlacedArea,
  t: Pick<Token, 'x' | 'y' | 'size' | 'elevation'>,
  gridSize: number,
): boolean {
  const c = circleAtHeight(p, t, gridSize);
  return !!c && insideArea(c, t, t.size, gridSize);
}

/** Steht die Figur auf der Hitzeseite einer Wand, ohne Mauer dazwischen? */
export const inHeat = (
  p: PlacedArea,
  t: Pick<Token, 'x' | 'y' | 'size' | 'elevation'>,
  gridSize: number,
): boolean => {
  if (!p.heat || !reachesToken({ ...p, circle: p.heat }, t, gridSize)) return false;
  const from = nearestInWall(p.area, t, gridSize);
  return !crossesWall(from.x, from.y, t.x, t.y, p.heatWalls ?? [], heightOf(t));
};

/** Führt der Weg von außen in die Fläche (auch nur im Vorbeigehen)? */
export function entersArea(
  c: Circle,
  path: readonly Point[],
  size: number,
  gridSize: number,
): boolean {
  const start = path[0];
  if (!start || insideArea(c, start, size, gridSize)) return false;
  if (byCells(c)) return path.slice(1).some((b, i) => crossesCells(c, path[i]!, b, size, gridSize));
  const r = reach(c, size, gridSize);
  return path.slice(1).some((b, i) => {
    const a = path[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2)) : 0;
    return Math.hypot(c.x - (a.x + k * dx), c.y - (a.y + k * dy)) <= r;
  });
}

/** Schwieriges Gelände aus Flächen für eine Figur, als Regionen für `difficultExtra`. */
export function areaTerrain(placed: readonly PlacedArea[], tokenId: string, side: Side): Region[] {
  return placed
    .filter((p) => p.area.difficult && areaAffects(p, tokenId, side))
    .flatMap(({ area, circle }) =>
      circlePieces(circle).map((points) => ({
        id: area.id,
        name: area.name,
        points,
        effect: 'difficult' as const,
        visible: true,
        trap: null,
        targetId: null,
        soundId: null,
        volume: 0,
      })),
    );
}

/** Flächen für Spieler: verdeckte fallen weg, Wirkungswerte und NSC-Wirker bleiben SL-Wissen. */
export function publicAreas(list: readonly SpellArea[] | undefined): SpellArea[] {
  return (list ?? [])
    .filter((a) => !a.hidden)
    .map(({ motion, ...a }) => ({
      ...a,
      ...(motion && a.authorId !== 'gm' ? { motion } : {}),
      effect: null,
      castId: '',
      caster: a.authorId === 'gm' ? null : a.caster,
    }));
}
