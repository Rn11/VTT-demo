import type { Paths, Terrain } from './dungeon-paths';
import type { PropKind } from './layout';
import type { RoomKind } from './samples-indoor';
import { middle, type Grid, type Rect } from './samples-kit';

/**
 * Zufallsverlies als Höhle: unregelmäßige Kammern in den Rechtecken des Verlieses, dazu gewundene
 * Gänge. Der Kern jeder Kammer (3×3) ist immer frei, so passen Begegnungen wie in Räume.
 */

const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Wie stark der Kammerrand vom Oval abweicht. */
const EDGE_NOISE = 0.5;
/** Aufschlag je Feld: Gänge weichen „hartem“ Fels aus und winden sich. */
const MAX_HARDNESS = 7;
/** Anteil der Gangfelder, die sich nach nebenan weiten. */
const WIDEN = 0.4;
/** Ab so vielen rundum offenen Feldern hat eine Kammer Platz für einen Tümpel. */
const POOL_CELLS = 6;
const POOL_CHANCE = 0.4;

/** Gänge in der Höhle: schmal gegraben, aber ohne lange Geraden. */
export const caveTerrain = (g: Grid): Terrain => ({
  tile: 'cave',
  turn: 1,
  hardness: Array.from({ length: g.w * g.h }, () => g.int(0, MAX_HARDNESS)),
});

const isCore = (r: Rect, x: number, y: number): boolean => {
  const m = middle(r);
  return Math.abs(x - m.x) <= 1 && Math.abs(y - m.y) <= 1;
};

/** Kammer als ausgefranstes Oval ins Rechteck graben. */
export function carveChamber(g: Grid, r: Rect): void {
  const [cx, cy] = [r.x + (r.w - 1) / 2, r.y + (r.h - 1) / 2];
  const cells = cellsOf(r).filter(({ x, y }) => {
    const d = ((x - cx) / (r.w / 2)) ** 2 + ((y - cy) / (r.h / 2)) ** 2;
    return d <= 1 + (g.rnd() - 0.5) * EDGE_NOISE || isCore(r, x, y);
  });
  for (const { x, y } of cells) g.set(x, y, 'cave');
  // Einzelne Löcher am Rand ohne Verbindung zur Kammer wieder schließen.
  const joined = new Set<string>();
  const queue = [middle(r)];
  for (const { x, y } of queue) {
    if (joined.has(`${x},${y}`)) continue;
    joined.add(`${x},${y}`);
    for (const [dx, dy] of DIRS) {
      const next = { x: x + dx, y: y + dy };
      if (inside(r, next.x, next.y) && g.is(next.x, next.y, 'cave')) queue.push(next);
    }
  }
  for (const { x, y } of cells) if (!joined.has(`${x},${y}`)) g.set(x, y, 'rock');
}

const inside = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

const cellsOf = (r: Rect): { x: number; y: number }[] =>
  Array.from({ length: r.w * r.h }, (_, i) => ({
    x: r.x + (i % r.w),
    y: r.y + Math.floor(i / r.w),
  }));

/** Gänge enden am Rechteck; von dort bis zur eigentlichen Kammer weitergraben. */
export function openEntries(g: Grid, r: Rect, entries: readonly number[]): void {
  const m = middle(r);
  for (const c of entries) {
    const [ex, ey] = [c % g.w, Math.floor(c / g.w)];
    // Gerade hinein, bis auf Höhe der Mitte, dann zur Mitte: trifft spätestens dort den Kern.
    const across = ex < r.x || ex >= r.x + r.w;
    let x = across ? ex + Math.sign(m.x - ex) : ex;
    let y = across ? ey : ey + Math.sign(m.y - ey);
    while (!g.is(x, y, 'cave')) {
      g.set(x, y, 'cave');
      if (across ? x !== m.x : y === m.y) x += Math.sign(m.x - x);
      else y += Math.sign(m.y - y);
    }
  }
}

/** Wäre mit diesem Feld irgendwo 3×3 offen? Dann sähe der Gang aus wie eine Kammer. */
const opensHall = (g: Grid, x: number, y: number): boolean => {
  const open = (a: number, b: number) => (a === x && b === y) || g.walkable(a, b);
  return [-2, -1, 0].some((oy) =>
    [-2, -1, 0].some((ox) =>
      [0, 1, 2].every((dy) => [0, 1, 2].every((dx) => open(x + ox + dx, y + oy + dy))),
    ),
  );
};

/**
 * Gänge stellenweise auf zwei Felder weiten. Abstand zu Kammern und Türen bleibt, damit kein Weg
 * an einer Geheimtür vorbei entsteht.
 */
export function widenTunnels(g: Grid, paths: Paths, rooms: readonly Rect[]): void {
  const nearRoom = (x: number, y: number) =>
    rooms.some((r) => x >= r.x - 1 && y >= r.y - 1 && x <= r.x + r.w && y <= r.y + r.h);
  for (const c of [...paths.corridor]) {
    if (!g.chance(WIDEN)) continue;
    const [dx, dy] = g.pick(DIRS);
    const [x, y] = [(c % g.w) + dx, Math.floor(c / g.w) + dy];
    const border = x < 1 || y < 1 || x >= g.w - 1 || y >= g.h - 1;
    if (border || !g.is(x, y, 'rock') || nearRoom(x, y) || g.nearDoor(x, y)) continue;
    if (!opensHall(g, x, y)) g.set(x, y, 'cave');
  }
}

/** Tümpel abseits der Mitte, nur wenn die Kammer groß genug ist. */
function pool(g: Grid, r: Rect): void {
  const open = cellsOf(r).filter(
    ({ x, y }) =>
      !isCore(r, x, y) &&
      [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => g.walkable(x + dx, y + dy))),
  );
  if (open.length < POOL_CELLS || !g.chance(POOL_CHANCE)) return;
  const at = g.pick(open);
  g.blob(
    at.x,
    at.y,
    1,
    'water',
    (x, y) => isCore(r, x, y) || !inside(r, x, y) || !g.is(x, y, 'cave'),
  );
}

const FURNISHING: Record<RoomKind, readonly (readonly [PropKind, min: number, max: number])[]> = {
  shrine: [
    ['torch', 2, 2],
    ['altar', 1, 1],
    ['bones', 2, 3],
    ['crystals', 1, 2],
  ],
  store: [
    ['barrel', 1, 2],
    ['crate', 1, 2],
    ['mushrooms', 1, 1],
  ],
  treasure: [
    ['chest', 1, 2],
    ['crystals', 1, 2],
  ],
  guard: [
    ['campfire', 1, 1],
    ['log', 1, 2],
    ['crate', 1, 1],
  ],
  lair: [
    ['bones', 2, 4],
    ['web', 0, 1],
    ['rubble', 1, 1],
  ],
};

/** Ragt über ein Feld hinaus oder gehört in die Runde: nicht an die Wand. */
const INNER: ReadonlySet<PropKind> = new Set(['altar', 'campfire', 'log']);

/** Kammer einrichten; die Mitte bleibt frei für die Begegnung. */
export function decorateChamber(g: Grid, r: Rect, entrance: boolean, use: RoomKind): void {
  const mid = middle(r);
  const wall = (x: number, y: number) => g.solidAround4(x, y) > 0;
  const spots = g
    .shuffle(cellsOf(r))
    .filter(({ x, y }) => g.walkable(x, y) && !g.nearDoor(x, y) && (x !== mid.x || y !== mid.y))
    // Am Rand zuerst, der Durchgang bleibt so eher frei.
    .toSorted((a, b) => Number(wall(b.x, b.y)) - Number(wall(a.x, a.y)));
  const put = (k: PropKind, count: number) => {
    const order = INNER.has(k) ? spots.toReversed() : spots;
    for (let n = 0; n < count; n++) if (!order.some(({ x, y }) => g.prop(k, x, y))) return;
  };
  // Treppe vor dem Tümpel: Der Eingang muss immer Platz finden.
  if (entrance) put('stairs', 1);
  else pool(g, r);
  for (const [k, min, max] of FURNISHING[use]) put(k, g.int(min, max));
  put('boulder', g.int(0, 2));
  put('mushrooms', g.int(0, 1));
}
