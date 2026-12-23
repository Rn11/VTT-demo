import { z } from 'zod';
import { doorDcSchema, type Wall } from '../walls';
import type { LightKind } from '../lights';
import { LAYOUT_MAX_ITEMS, layoutItemSchema, type LayoutItem } from './items';

/**
 * Bauplan einer Karte aus Kacheln (Map-Builder und Beispielkarten). Daraus entstehen Kartenbild
 * (render.ts), Wände und Türen fürs Sichtsystem. Raster: eine Kachel = ein Feld der Szene.
 */

/** Kartenpixel je Feld im gerenderten Bild. */
export const LAYOUT_CELL = 70;
export const LAYOUT_MIN = 4;
export const LAYOUT_MAX = 60;
export const LAYOUT_MAX_PROPS = 600;
export const LAYOUT_MAX_DOORS = 120;

/**
 * Bodenarten (ein Zeichen je Feld). `solid`: Fels, Mauer, dichter Wald – an ihren Kanten zu
 * begehbarem Boden entstehen Wände.
 */
export const TILE_KINDS = {
  rock: { ch: 'x', solid: true },
  wall: { ch: '#', solid: true },
  forest: { ch: 'T', solid: true },
  stone: { ch: 'f', solid: false },
  wood: { ch: 'w', solid: false },
  cave: { ch: 'k', solid: false },
  grass: { ch: 'g', solid: false },
  dirt: { ch: 'd', solid: false },
  cobble: { ch: 'c', solid: false },
  sand: { ch: 's', solid: false },
  water: { ch: '~', solid: false },
  carpet: { ch: 'r', solid: false },
} as const;

export type TileKind = keyof typeof TILE_KINDS;
export const TILE_LIST = Object.keys(TILE_KINDS) as TileKind[];
const BY_CHAR = new Map<string, TileKind>(TILE_LIST.map((k) => [TILE_KINDS[k].ch, k]));
const TILE_CHARS = TILE_LIST.map((k) => TILE_KINDS[k].ch).join('');

export const tileChar = (k: TileKind): string => TILE_KINDS[k].ch;
export const tileKind = (ch: string): TileKind => BY_CHAR.get(ch) ?? 'rock';

/** Einrichtung und Natur, gezeichnet über dem Boden (nur Bild, keine Wände). */
export const PROP_KINDS = [
  'table',
  'chair',
  'barrel',
  'crate',
  'chest',
  'bed',
  'shelf',
  'pillar',
  'torch',
  'campfire',
  'tree',
  'bush',
  'boulder',
  'statue',
  'well',
  'stairs',
  'altar',
  'bones',
  'rug',
  'fountain',
  'bridge',
  'boat',
  'tent',
  'log',
  'stump',
  'mushrooms',
  'reeds',
  'rubble',
  'coffin',
  'throne',
  'cauldron',
  'web',
  'crystals',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export interface Prop {
  k: PropKind;
  /** Mitte in Feldern (halbe Felder erlaubt). */
  x: number;
  y: number;
  /** Drehung in Vierteln (0–3). */
  r?: number;
}

/** Tür mitten durch Feld (x, y); `h` waagerecht, `v` senkrecht. */
export interface LayoutDoor {
  x: number;
  y: number;
  d: 'h' | 'v';
  /** Geheimtür: im Kartenbild Fels statt Durchgang. */
  secret?: boolean;
  locked?: boolean;
  /** SG fürs Knacken, Aufbrechen und Finden (wie `Door`). */
  pickDc?: number;
  forceDc?: number;
  findDc?: number;
}

export interface MapLayout {
  v: 1;
  w: number;
  h: number;
  /** Zeilenweise, je Feld ein Zeichen aus TILE_KINDS. Länge w·h. */
  tiles: string;
  doors: LayoutDoor[];
  props: Prop[];
  /**
   * Fallen, Beute und Begegnungen, die beim Speichern in die Szene wandern. Danach gehören sie der
   * Szene; der gespeicherte Bauplan enthält sie nicht mehr.
   */
  items?: LayoutItem[];
  /** Zufallssamen für Texturen (gleicher Samen = gleiches Bild). */
  seed: number;
}

const cells = z.number().int().min(LAYOUT_MIN).max(LAYOUT_MAX);

export const mapLayoutSchema = z
  .object({
    v: z.literal(1),
    w: cells,
    h: cells,
    tiles: z
      .string()
      .max(LAYOUT_MAX * LAYOUT_MAX)
      .regex(new RegExp(`^[${TILE_CHARS.replace(/[~\]\\^-]/g, '\\$&')}]*$`)),
    doors: z
      .array(
        z.object({
          x: z.number().int().min(0).max(LAYOUT_MAX),
          y: z.number().int().min(0).max(LAYOUT_MAX),
          d: z.enum(['h', 'v']),
          secret: z.boolean().optional(),
          locked: z.boolean().optional(),
          pickDc: doorDcSchema.optional(),
          forceDc: doorDcSchema.optional(),
          findDc: doorDcSchema.optional(),
        }),
      )
      .max(LAYOUT_MAX_DOORS),
    props: z
      .array(
        z.object({
          k: z.enum(PROP_KINDS),
          x: z.number().min(0).max(LAYOUT_MAX),
          y: z.number().min(0).max(LAYOUT_MAX),
          r: z.number().int().min(0).max(3).optional(),
        }),
      )
      .max(LAYOUT_MAX_PROPS),
    items: z.array(layoutItemSchema).max(LAYOUT_MAX_ITEMS).optional(),
    seed: z
      .number()
      .int()
      .min(0)
      .max(2 ** 31),
  })
  .refine((l) => l.tiles.length === l.w * l.h, { message: 'tiles length' })
  .refine((l) => l.doors.every((d) => d.x < l.w && d.y < l.h), { message: 'door outside' })
  .refine((l) => (l.items ?? []).every((i) => i.x < l.w && i.y < l.h), { message: 'item outside' });

/** Leerer Bauplan, ganz mit einer Bodenart gefüllt. */
export function emptyLayout(w: number, h: number, fill: TileKind = 'rock', seed = 1): MapLayout {
  return { v: 1, w, h, tiles: tileChar(fill).repeat(w * h), doors: [], props: [], seed };
}

export function tileAt(l: MapLayout, x: number, y: number): TileKind | null {
  if (x < 0 || y < 0 || x >= l.w || y >= l.h) return null;
  return tileKind(l.tiles[y * l.w + x]!);
}

export const isSolid = (k: TileKind | null): boolean => (k ? TILE_KINDS[k].solid : false);

/** Neuer Bauplan mit geänderten Feldern (unveränderlich). */
export function withTiles(
  l: MapLayout,
  changes: Iterable<readonly [x: number, y: number, k: TileKind]>,
): MapLayout {
  const arr = l.tiles.split('');
  let changed = false;
  for (const [x, y, k] of changes) {
    if (x < 0 || y < 0 || x >= l.w || y >= l.h) continue;
    const ch = tileChar(k);
    if (arr[y * l.w + x] !== ch) {
      arr[y * l.w + x] = ch;
      changed = true;
    }
  }
  return changed ? { ...l, tiles: arr.join('') } : l;
}

/** Größe ändern; Inhalt bleibt oben links, neue Felder bekommen `fill`. */
export function resizeLayout(l: MapLayout, w: number, h: number, fill: TileKind): MapLayout {
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) row += x < l.w && y < l.h ? l.tiles[y * l.w + x]! : tileChar(fill);
    rows.push(row);
  }
  return {
    ...l,
    w,
    h,
    tiles: rows.join(''),
    doors: l.doors.filter((d) => d.x < w && d.y < h),
    props: l.props.filter((p) => p.x < w && p.y < h),
    ...(l.items ? { items: l.items.filter((i) => i.x < w && i.y < h) } : {}),
  };
}

/**
 * Wände an allen Kanten zwischen festem und begehbarem Feld, zu langen Strecken zusammengefasst.
 * Der Kartenrand bekommt keine Wand.
 */
export function layoutWalls(l: MapLayout): Wall[] {
  const S = LAYOUT_CELL;
  const out: Wall[] = [];
  const boundary = (a: TileKind | null, b: TileKind | null) =>
    a !== null && b !== null && isSolid(a) !== isSolid(b);
  // Waagerechte Kanten: zwischen Zeile y-1 und y.
  for (let y = 1; y < l.h; y++) {
    let start = -1;
    for (let x = 0; x <= l.w; x++) {
      const on = x < l.w && boundary(tileAt(l, x, y - 1), tileAt(l, x, y));
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        out.push([start * S, y * S, x * S, y * S]);
        start = -1;
      }
    }
  }
  // Senkrechte Kanten: zwischen Spalte x-1 und x.
  for (let x = 1; x < l.w; x++) {
    let start = -1;
    for (let y = 0; y <= l.h; y++) {
      const on = y < l.h && boundary(tileAt(l, x - 1, y), tileAt(l, x, y));
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        out.push([x * S, start * S, x * S, y * S]);
        start = -1;
      }
    }
  }
  return out;
}

/** So tief und (zu jeder Seite) so breit wird vor einer Geheimtür nach dem Raum gesucht. */
const ROOM_PROBE = 3;

/** Begehbare Felder vor der Tür in Richtung `dir` (-1 = oben/links, 1 = unten/rechts). */
function openBeyond(l: MapLayout, d: LayoutDoor, dir: -1 | 1): number {
  let n = 0;
  for (let deep = 1; deep <= ROOM_PROBE; deep++)
    for (let side = -ROOM_PROBE; side <= ROOM_PROBE; side++) {
      const [x, y] = d.d === 'h' ? [d.x + side, d.y + dir * deep] : [d.x + dir * deep, d.y + side];
      const k = tileAt(l, x, y);
      if (k && !isSolid(k)) n++;
    }
  return n;
}

/**
 * Lage der Tür im Feld (0–1): gewöhnlich in der Mitte. Geheimtüren schließen bündig mit dem Raum
 * ab (der offeneren Seite), sonst verriete sie eine Nische in der Wand.
 */
export function doorDepth(l: MapLayout, d: LayoutDoor): number {
  if (!d.secret) return 0.5;
  return openBeyond(l, d, -1) >= openBeyond(l, d, 1) ? 0 : 1;
}

/** Türen als Strecken [x1, y1, x2, y2] in Kartenpixeln (quer durchs Feld). */
export function layoutDoorSegments(l: MapLayout): [number, number, number, number][] {
  const S = LAYOUT_CELL;
  return l.doors.map((d) => {
    const at = doorDepth(l, d);
    return d.d === 'h'
      ? [d.x * S, (d.y + at) * S, (d.x + 1) * S, (d.y + at) * S]
      : [(d.x + at) * S, d.y * S, (d.x + at) * S, (d.y + 1) * S];
  });
}

/** Bauplan, wie ihn das Kartenbild zeigt: Geheimtüren als Fels bzw. Mauer wie nebenan. */
export function disguiseSecrets(l: MapLayout): MapLayout {
  const secrets = l.doors.filter((d) => d.secret);
  if (secrets.length === 0) return l;
  const beside = (d: LayoutDoor): TileKind => {
    const k = d.d === 'h' ? tileAt(l, d.x - 1, d.y) : tileAt(l, d.x, d.y - 1);
    return k && isSolid(k) ? k : 'rock';
  };
  return {
    ...withTiles(
      l,
      secrets.map((d) => [d.x, d.y, beside(d)] as const),
    ),
    doors: l.doors.filter((d) => !d.secret),
  };
}

/** Einrichtung, die leuchtet. */
const GLOWING_PROPS: Partial<Record<PropKind, LightKind>> = { torch: 'torch', campfire: 'hearth' };

/** Fackeln und Feuer als Lichtquellen (Mitte in Kartenpixeln), je Platz höchstens eine. */
export function layoutLights(l: MapLayout): { kind: LightKind; x: number; y: number }[] {
  const places = new Map<string, { kind: LightKind; x: number; y: number }>();
  for (const p of l.props) {
    const kind = GLOWING_PROPS[p.k];
    if (!kind) continue;
    const [x, y] = [Math.round(p.x * LAYOUT_CELL), Math.round(p.y * LAYOUT_CELL)];
    places.set(`${x},${y}`, { kind, x, y });
  }
  return [...places.values()];
}

/** Passende Türrichtung für ein Feld: quer zum Durchgang (Wände links+rechts → waagerecht). */
export function doorDirection(l: MapLayout, x: number, y: number): 'h' | 'v' {
  const lr = isSolid(tileAt(l, x - 1, y)) && isSolid(tileAt(l, x + 1, y));
  const ud = isSolid(tileAt(l, x, y - 1)) && isSolid(tileAt(l, x, y + 1));
  if (lr && !ud) return 'h';
  if (ud && !lr) return 'v';
  return 'v';
}

/** Kleiner, fester Zufallsgenerator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
