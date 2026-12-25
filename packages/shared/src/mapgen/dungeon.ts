import type { CompendiumEntry } from '../compendium';
import type { LayoutDoor, MapLayout } from './layout';
import type { LayoutEncounter, LayoutTrap } from './items';
import { MonsterPicker, type Party } from './dungeon-monsters';
import { Paths, ROOM_GAP } from './dungeon-paths';
import {
  carveChamber,
  caveTerrain,
  decorateChamber,
  openEntries,
  widenTunnels,
} from './dungeon-cave';
import { decorateRoom, type RoomKind } from './samples-indoor';
import { Grid, middle, normSeed, type Rect } from './samples-kit';

/**
 * Zufallsverlies mit Inhalt, gemauert oder als Höhle: Räume, Gänge, Türen, Geheimtüren, Fallen, Truhen und Begegnungen,
 * passend zu Größe, Raumzahl und Stufe. Gleicher Samen = gleiches Verlies. Namen und Beute
 * (Texte) ergänzt der Client je Sprache.
 */

export const DUNGEON_SIZES = {
  small: { w: 30, h: 22, maxRooms: 5 },
  medium: { w: 42, h: 30, maxRooms: 10 },
  large: { w: 58, h: 42, maxRooms: 18 },
} as const;
export type DungeonSize = keyof typeof DUNGEON_SIZES;
export const DUNGEON_MIN_ROOMS = 3;
export const DUNGEON_MAX_LEVEL = 20;
export const DUNGEON_MAX_PARTY = 10;

/** Gemauerte Räume mit Türen oder natürliche Kammern. */
export const DUNGEON_SHAPES = ['rooms', 'cave'] as const;
export type DungeonShape = (typeof DUNGEON_SHAPES)[number];

export interface DungeonOptions extends Party {
  seed: number;
  shape: DungeonShape;
  extent: DungeonSize;
  rooms: number;
  secrets: boolean;
  traps: boolean;
  loot: boolean;
  encounters: boolean;
}

export const TRAP_KINDS = ['pit', 'darts', 'blade', 'fire', 'gas', 'lightning'] as const;
export type TrapKind = (typeof TRAP_KINDS)[number];
type TrapEffect = Pick<LayoutTrap, 'ability' | 'damageType' | 'condition' | 'rounds'>;
type TrapSpotEffect = TrapEffect & Pick<LayoutTrap, 'dc' | 'damage'>;

const TRAP_EFFECTS: Record<TrapKind, TrapEffect> = {
  pit: { ability: 'dex', damageType: 'bludgeoning', condition: 'prone' },
  darts: { ability: 'dex', damageType: 'piercing' },
  blade: { ability: 'dex', damageType: 'slashing' },
  fire: { ability: 'dex', damageType: 'fire' },
  gas: { ability: 'con', damageType: 'poison', condition: 'poisoned', rounds: 10 },
  lightning: { ability: 'dex', damageType: 'lightning' },
};

/** Wie wertvoll eine Truhe ist. */
export const LOOT_TIERS = ['small', 'chest', 'hoard'] as const;
export type LootTier = (typeof LOOT_TIERS)[number];

/** Werte einer Falle, passend zu System und Stufe. */
export const trapEffect = (
  kind: TrapKind,
  { system, level }: Pick<Party, 'system' | 'level'>,
): TrapSpotEffect => {
  const tier = tierOf(level);
  const damage = (system === 'dnd5e' ? TRAP_DICE_5E : TRAP_DICE_OTHER)[tier]!;
  return { ...TRAP_EFFECTS[kind], dc: BASE_DC + 2 * tier, damage };
};

export type DungeonSpot = { x: number; y: number } & (
  | { kind: 'trap'; trap: TrapKind; effect: TrapSpotEffect }
  | { kind: 'loot'; tier: LootTier }
  | { kind: 'encounter'; boss: boolean; groups: LayoutEncounter['groups'] }
);

export interface Dungeon {
  layout: MapLayout;
  spots: DungeonSpot[];
}

/** Letzte Stufe je Spielabschnitt: bestimmt SG und Fallenschaden. */
const TIER_ENDS = [4, 10, 16] as const;
const TRAP_DICE_5E = ['2d6', '4d6', '8d6', '12d6'] as const;
/** Andere Systeme haben weniger Trefferpunkte. */
const TRAP_DICE_OTHER = ['1d6', '2d6', '3d6', '4d6'] as const;
const BASE_DC = 12;
/** Aufbrechen ist schwerer als Knacken. */
const FORCE_EXTRA = 2;
const HOARD_LEVEL = 5;

const CHANCE = {
  door: 0.8,
  locked: 0.2,
  bossLocked: 0.5,
  secret: 0.6,
  encounter: 0.6,
  smallLoot: 0.35,
} as const;

const tierOf = (level: number): number => TIER_ENDS.filter((end) => level > end).length;

/* --- Räume --- */

/** Ein Versuch, `n` Räume zu verteilen; jeder Versuch baut etwas kleiner. */
function tryRooms(g: Grid, n: number, shrink: number): Rect[] {
  const rooms: Rect[] = [];
  const [maxW, maxH] = [Math.max(5, 8 - shrink), Math.max(4, 7 - shrink)];
  for (let i = 0; i < 300 && rooms.length < n; i++) {
    const w = g.int(4, maxW);
    const h = g.int(4, maxH);
    const x = g.int(ROOM_GAP, g.w - w - ROOM_GAP);
    const y = g.int(ROOM_GAP, g.h - h - ROOM_GAP);
    const clash = rooms.some(
      (o) =>
        x < o.x + o.w + ROOM_GAP &&
        o.x < x + w + ROOM_GAP &&
        y < o.y + o.h + ROOM_GAP &&
        o.y < y + h + ROOM_GAP,
    );
    if (!clash) rooms.push({ x, y, w, h });
  }
  return rooms;
}

const ROOM_TRIES = 60;

function placeRooms(g: Grid, n: number): Rect[] {
  let best: Rect[] = [];
  for (let i = 0; i < ROOM_TRIES && best.length < n; i++) {
    const next = tryRooms(g, n, Math.floor(i / 4));
    if (next.length > best.length) best = next;
  }
  // Eingang ganz links.
  return best.toSorted((a, b) => a.x - b.x || a.y - b.y);
}

const gap = (a: Rect, b: Rect): number => {
  const [p, q] = [middle(a), middle(b)];
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
};

/* --- Verbindungen --- */

type Link = readonly [number, number];

/** Alle Räume über kurze Wege verbinden, dazu einige Rundwege. */
function linkRooms(g: Grid, rooms: readonly Rect[]): Link[] {
  const joined = [0];
  const links: Link[] = [];
  while (joined.length < rooms.length) {
    let best: { link: Link; d: number } | null = null;
    for (const a of joined)
      rooms.forEach((r, b) => {
        if (joined.includes(b)) return;
        const d = gap(rooms[a]!, r);
        if (!best || d < best.d) best = { link: [a, b], d };
      });
    const { link } = best!;
    links.push(link);
    joined.push(link[1]);
  }
  const spare = rooms.flatMap((r, a) =>
    rooms
      .map((o, b) => ({ link: [a, b] as Link, d: gap(r, o) }))
      .filter(({ link: [x, y] }) => x < y && !links.some((l) => l.includes(x) && l.includes(y))),
  );
  const near = spare.toSorted((p, q) => p.d - q.d).slice(0, Math.ceil(rooms.length / 2));
  const loops = g.shuffle(near).slice(0, Math.floor(rooms.length / 5));
  return [...links, ...loops.map((s) => s.link)];
}

/** Schritte vom Eingang je Raum. */
function depths(n: number, links: readonly Link[]): number[] {
  const depth = new Array<number>(n).fill(-1);
  const queue = [0];
  depth[0] = 0;
  for (const a of queue)
    for (const l of links) {
      if (!l.includes(a)) continue;
      const b = l[0] === a ? l[1] : l[0];
      if (depth[b] !== -1) continue;
      depth[b] = depth[a]! + 1;
      queue.push(b);
    }
  return depth;
}

/* --- Türen --- */

interface DoorPlan {
  g: Grid;
  paths: Paths;
  rooms: readonly Rect[];
  boss: number;
  dc: number;
  /** Sackgassen, die eine Geheimtür bekommen sollen. */
  hide: readonly number[];
  /** Nur Geheimtüren: Höhlen haben offene Durchgänge. */
  secretOnly: boolean;
}

/** Türen setzen; liefert sie mit Schloss/Geheimnis und die tatsächlich versteckten Räume. */
function placeDoors({ g, paths, rooms, boss, dc, hide, secretOnly }: DoorPlan) {
  const looks = new Map<number, Partial<LayoutDoor>>();
  const doorAt = (c: number) => g.door(c % g.w, Math.floor(c / g.w));
  const hidden = hide.filter((i) => {
    const entries = paths.entries(i);
    if (entries.length !== 1 || !doorAt(entries[0]!)) return false;
    looks.set(entries[0]!, { secret: true, findDc: dc });
    return true;
  });
  if (!secretOnly)
    rooms.forEach((_, i) => {
      for (const c of paths.entries(i)) {
        if (looks.has(c) || (i !== boss && !g.chance(CHANCE.door)) || !doorAt(c)) continue;
        const locked = i !== 0 && g.chance(i === boss ? CHANCE.bossLocked : CHANCE.locked);
        looks.set(c, locked ? { locked: true, pickDc: dc, forceDc: dc + FORCE_EXTRA } : {});
      }
    });
  const doors = g.doors.map((d): LayoutDoor => ({ ...d, ...looks.get(d.y * g.w + d.x) }));
  return { doors, hidden };
}

/* --- Inhalt --- */

type Spot<K> = Extract<DungeonSpot, { kind: K }>;

interface TrapPlan {
  g: Grid;
  paths: Paths;
  count: number;
  /** Felder der Räume außer dem Eingang. */
  roomCells: readonly number[];
  /** Schon belegt (Truhen, Begegnungen). */
  taken: readonly DungeonSpot[];
}

function placeTraps(
  { g, paths, count, roomCells, taken }: TrapPlan,
  o: DungeonOptions,
): Spot<'trap'>[] {
  const free = (cells: readonly number[]) =>
    g
      .shuffle(cells)
      .map((c) => ({ x: c % g.w, y: Math.floor(c / g.w) }))
      .filter(
        ({ x, y }) =>
          g.free(x, y) && !g.nearDoor(x, y) && !taken.some((t) => t.x === x && t.y === y),
      );
  const spread = free([...paths.corridor]).reduce<{ x: number; y: number }[]>(
    (list, p) =>
      list.length < count && list.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 4)
        ? [...list, p]
        : list,
    [],
  );
  // Kurze Gänge bestehen nur aus Türen: dann liegt die Falle in einem Raum.
  const chosen = spread.length > 0 ? spread : free(roomCells).slice(0, 1);
  return chosen.map((p) => {
    const trap = g.pick(TRAP_KINDS);
    return { ...p, kind: 'trap', trap, effect: trapEffect(trap, o) };
  });
}

/** Jede Truhe im Raum bekommt Beute. */
function chestLoot(g: Grid, r: Rect, tier: LootTier): Spot<'loot'>[] {
  return g.props
    .filter((p) => p.k === 'chest')
    .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
    .filter((p) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h)
    .map((p, i) => ({ ...p, kind: 'loot', tier: i === 0 ? tier : 'small' }));
}

/** Truhe dazustellen, wenn die Einrichtung keine mitbringt. */
function ensureChest(g: Grid, r: Rect): void {
  if (chestLoot(g, r, 'small').length > 0) return;
  // Die Mitte gehört der Begegnung.
  const mid = middle(r);
  const ok = (x: number, y: number) =>
    g.free(x, y) && !g.nearDoor(x, y) && (x !== mid.x || y !== mid.y);
  g.scatter('chest', 1, ok, r);
}

export function generateDungeon(o: DungeonOptions, monsters: readonly CompendiumEntry[]): Dungeon {
  const { w, h, maxRooms } = DUNGEON_SIZES[o.extent];
  const g = new Grid(w, h, 'rock', normSeed(o.seed));
  const rooms = placeRooms(g, Math.max(DUNGEON_MIN_ROOMS, Math.min(maxRooms, o.rooms)));
  const cave = o.shape === 'cave';
  for (const r of rooms)
    if (cave) carveChamber(g, r);
    else g.rect(r.x, r.y, r.w, r.h, 'stone');
  const links = linkRooms(g, rooms);
  const paths = new Paths(g, rooms, cave ? caveTerrain(g) : undefined);
  for (const [a, b] of links) paths.connect(a, b);
  if (cave) rooms.forEach((r, i) => openEntries(g, r, paths.entries(i)));

  const depth = depths(rooms.length, links);
  const boss = depth.lastIndexOf(Math.max(...depth));
  const ends = rooms.flatMap((_, i) =>
    i !== 0 && i !== boss && links.filter((l) => l.includes(i)).length === 1 ? [i] : [],
  );
  const hide = o.secrets ? ends.filter((_, n) => n === 0 || g.chance(CHANCE.secret)) : [];
  const dc = BASE_DC + 2 * tierOf(o.level);
  const { doors, hidden } = placeDoors({ g, paths, rooms, boss, dc, hide, secretOnly: cave });
  if (cave) widenTunnels(g, paths, rooms);

  const picker = new MonsterPicker(monsters, o, g);
  const spots = rooms.flatMap((r, i): DungeonSpot[] => {
    const isBoss = i === boss;
    const secret = hidden.includes(i);
    const guarded = isBoss || (i !== 0 && !secret && g.chance(CHANCE.encounter));
    // Kammern sind an den Ecken rund.
    const space = Math.min(r.w, r.h) - (cave ? 1 : 0);
    const groups = o.encounters && guarded ? picker.pick({ space, boss: isBoss }) : null;
    const use: RoomKind = isBoss
      ? 'shrine'
      : secret
        ? 'treasure'
        : guarded
          ? g.pick(['guard', 'lair'])
          : 'store';
    if (cave) decorateChamber(g, r, i === 0, use);
    else decorateRoom(g, r, paths.corridor, i === 0, use);
    if (o.loot && (isBoss || secret || (i !== 0 && g.chance(CHANCE.smallLoot)))) ensureChest(g, r);
    const rich: LootTier = isBoss && o.level >= HOARD_LEVEL ? 'hoard' : 'chest';
    return [
      ...(groups ? [{ ...middle(r), kind: 'encounter' as const, boss: isBoss, groups }] : []),
      ...(o.loot ? chestLoot(g, r, isBoss || secret ? rich : 'small') : []),
    ];
  });
  const roomCells = rooms
    .slice(1)
    .flatMap((r) =>
      Array.from(
        { length: r.w * r.h },
        (_, i) => (r.y + Math.floor(i / r.w)) * g.w + r.x + (i % r.w),
      ),
    );
  const count = Math.ceil(rooms.length / 3);
  const traps = o.traps ? placeTraps({ g, paths, count, roomCells, taken: spots }, o) : [];
  g.scatter('rubble', 3, (x, y) => paths.corridor.has(y * g.w + x) && !g.nearDoor(x, y));
  g.webs(3, (x, y) => g.is(x, y, 'stone', 'cave'));
  return { layout: { ...g.toLayout(), doors }, spots: [...traps, ...spots] };
}
