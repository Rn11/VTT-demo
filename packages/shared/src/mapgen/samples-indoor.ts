import type { MapLayout, PropKind } from './layout';
import { Grid, type Legend, type Rect, fromTemplate } from './samples-kit';

/** Innenkarten: Gewölbe (zufällig), Taverne, Krypta, Festung (fest). */

// ---------- Gewölbe ----------

export const inRect = (r: Rect, x: number, y: number) =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

function placeRooms(g: Grid): Rect[] {
  const rooms: Rect[] = [];
  for (let i = 0; i < 120 && rooms.length < 9; i++) {
    const w = g.int(4, 8);
    const h = g.int(4, 6);
    const r = { x: g.int(1, g.w - w - 1), y: g.int(1, g.h - h - 1), w, h };
    const clash = rooms.some(
      (o) =>
        r.x < o.x + o.w + 2 && o.x < r.x + r.w + 2 && r.y < o.y + o.h + 2 && o.y < r.y + r.h + 2,
    );
    if (!clash) rooms.push(r);
  }
  return rooms.sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2));
}

function carveCorridor(g: Grid, a: Rect, b: Rect, corr: Set<number>): void {
  const ax = a.x + Math.floor(a.w / 2);
  const ay = a.y + Math.floor(a.h / 2);
  const bx = b.x + Math.floor(b.w / 2);
  const by = b.y + Math.floor(b.h / 2);
  const dig = (x: number, y: number) => {
    if (g.is(x, y, 'rock')) {
      g.set(x, y, 'stone');
      corr.add(y * g.w + x);
    }
  };
  const hx = (y: number) => {
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) dig(x, y);
  };
  const vy = (x: number) => {
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) dig(x, y);
  };
  if (g.chance(0.5)) {
    hx(ay);
    vy(bx);
  } else {
    vy(ax);
    hx(by);
  }
}

/** Randfelder eines Raums an Fels, nicht neben Gang/Tür. */
function wallSpots(g: Grid, r: Rect, corr: Set<number>): [number, number][] {
  const out: [number, number][] = [];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      if (g.solidAround4(x, y) === 0) continue;
      const nearCorr = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => corr.has((y + dy!) * g.w + x + dx!));
      if (!nearCorr && !g.nearDoor(x, y)) out.push([x, y]);
    }
  return g.shuffle(out);
}

export type RoomKind = 'shrine' | 'store' | 'treasure' | 'guard' | 'lair';

/** Raum einrichten; ohne `use` entscheidet der Zufall, wozu er dient. */
export function decorateRoom(
  g: Grid,
  r: Rect,
  corr: Set<number>,
  entrance: boolean,
  use?: RoomKind,
): void {
  if (r.w >= 6 && r.h >= 5) {
    g.prop('pillar', r.x + 1, r.y + 1);
    g.prop('pillar', r.x + r.w - 2, r.y + 1);
    g.prop('pillar', r.x + 1, r.y + r.h - 2);
    g.prop('pillar', r.x + r.w - 2, r.y + r.h - 2);
  }
  const spots = wallSpots(g, r, corr);
  const put = (k: PropKind, count: number) => {
    for (let c = 0; c < count && spots.length; c++) {
      const [x, y] = spots.pop()!;
      g.prop(k, x, y);
    }
  };
  put('torch', 2);
  if (entrance) put('stairs', 1);
  const cx = r.x + Math.floor(r.w / 2);
  const cy = r.y + Math.floor(r.h / 2);
  const kind = use ?? g.pick(['store', 'treasure', 'guard', 'lair'] as const);
  if (kind === 'shrine') {
    g.prop('altar', cx, r.y + 1 < cy ? r.y + 1 : cy);
    g.prop('statue', cx - 1, r.y);
    g.prop('statue', cx + 1, r.y);
    put('bones', 2);
  } else if (kind === 'store') {
    put('barrel', g.int(2, 3));
    put('crate', g.int(2, 3));
    put('shelf', 1);
  } else if (kind === 'treasure') {
    put('chest', 2);
    put('barrel', 1);
    g.prop('rug', cx, cy, g.int(0, 1));
  } else if (kind === 'guard') {
    g.prop('table', cx, cy);
    g.prop('chair', cx - 1, cy, 1);
    g.prop('chair', cx + 1, cy, 3);
    put('crate', 1);
    put('bed', 1);
  } else {
    put('bones', g.int(2, 4));
    put('chest', 1);
    g.scatter('bones', 1, (x, y) => g.free(x, y), r);
  }
}

export function buildDungeon(seed: number): MapLayout {
  const g = new Grid(32, 22, 'rock', seed);
  const rooms = placeRooms(g);
  for (const r of rooms) g.rect(r.x, r.y, r.w, r.h, 'stone');
  const corr = new Set<number>();
  for (let i = 1; i < rooms.length; i++) carveCorridor(g, rooms[i - 1]!, rooms[i]!, corr);
  if (rooms.length > 3) carveCorridor(g, rooms[0]!, rooms[g.int(2, rooms.length - 1)]!, corr);
  // Türen: Gangfeld direkt am Raum, das in einer Lücke sitzt.
  for (const c of corr) {
    const x = c % g.w;
    const y = Math.floor(c / g.w);
    const atRoom = rooms.some(
      (r) =>
        inRect(r, x + 1, y) || inRect(r, x - 1, y) || inRect(r, x, y + 1) || inRect(r, x, y - 1),
    );
    if (atRoom && g.chance(0.75)) g.door(x, y);
  }
  rooms.forEach((r, i) =>
    decorateRoom(g, r, corr, i === 0, i === rooms.length - 1 ? 'shrine' : undefined),
  );
  // Gänge: etwas Schutt.
  g.scatter('bones', 3, (x, y) => corr.has(y * g.w + x) && !g.nearDoor(x, y));
  g.scatter('rubble', 2, (x, y) => corr.has(y * g.w + x) && !g.nearDoor(x, y));
  g.webs(3, (x, y) => g.is(x, y, 'stone'));
  return g.toLayout();
}

// ---------- Taverne ----------

const TAVERN: readonly string[] = [
  'gegggggu' + 'g'.repeat(17) + 'ueg',
  'g##########################g',
  'g#bwwX#bwwX#bwwX#KOffFffKK#g',
  'g#wwwQ#wwwQ#wwwQ#ffoofffff#g',
  'g#wRww#wRww#wRww#fjoojfffO#g',
  'g###D####D####D##fffffffffHd',
  'g#QwwwwwwwwwwwwQ#VffffffKK#d',
  'g#wwhwwwwhwwwwww#fffffffff#d',
  'g#whthwwwhthwwww#####D#####d',
  'g#wwhwwwwhwwwwwwwwSSwwwSBB#d',
  'g#FwwwwRwwwwwwwwwwCCCCCCCw#d',
  'g#wwhwwwwhwwwwwwwwwhwhwhww#d',
  'g#whthwwwhthwwwwwwww#######d',
  'g#wwhwwwwhwwwwwwwwww#BCwCB#d',
  'g#wwwwwwwwwwwwwwwwwwDwwwwX#d',
  'g#QwwwwwwwwwwwwBCwwC#CBwCC#d',
  'g#######D##################d',
  'guggggggdddddddddddddddddddd',
  'ggggegggdggggggggggguggggegg',
  'gegggggddggggggggggggggggggu',
];

const TAVERN_LEGEND: Legend = {
  e: ['grass', 'tree'],
  u: ['grass', 'bush'],
  D: ['wood', 'door'],
  H: ['stone', 'door'],
  b: ['wood', 'bed'],
  X: ['wood', 'chest'],
  Q: ['wood', 'torch'],
  R: ['wood', 'rug'],
  t: ['wood', 'table'],
  h: ['wood', 'chair'],
  B: ['wood', 'barrel'],
  C: ['wood', 'crate'],
  S: ['wood', 'shelf'],
  F: ['stone', 'campfire'],
  K: ['stone', 'barrel'],
  O: ['stone', 'crate'],
  o: ['stone', 'table'],
  j: ['stone', 'chair'],
  V: ['stone', 'shelf'],
};

export const buildTavern = (seed: number): MapLayout =>
  fromTemplate(TAVERN, TAVERN_LEGEND, seed).toLayout();

// ---------- Krypta ----------

const X8 = 'xxxxxxxx';
const CRYPT: readonly string[] = [
  'x'.repeat(25),
  'x'.repeat(25),
  X8 + 'ffYfAfYff' + X8,
  X8 + 'qfrrrrrfq' + X8,
  X8 + 'fIfrrrfIf' + X8,
  'xxZfffqx' + 'fffrrrfff' + 'xqfffZxx',
  'xxXffffE' + 'fffrrrfff' + 'EffffXxx',
  'xxffffZx' + 'fIfrrrfIf' + 'xZffffxx',
  'xxXfOffx' + 'fffrrrfff' + 'xffOfXxx',
  X8 + 'fffrrrfff' + X8,
  X8 + 'fIfrrrfIf' + X8,
  X8 + 'fffrrrfff' + X8,
  'xxZfffqx' + 'fffrrrfff' + 'xqfffZxx',
  'xxYffffE' + 'fIfrrrfIf' + 'EffffYxx',
  'xxfOfffx' + 'fffrrrfff' + 'xfffZfxx',
  'xxXffZfx' + 'fffrrrfff' + 'xfOffXxx',
  X8 + 'fIfrrrfIf' + X8,
  X8 + 'qffrrrffq' + X8,
  'x'.repeat(12) + 'E' + 'x'.repeat(12),
  'x'.repeat(10) + 'qfrfq' + 'x'.repeat(10),
  'x'.repeat(10) + 'ffPff' + 'x'.repeat(10),
  'x'.repeat(25),
];

const CRYPT_LEGEND: Legend = {
  Y: ['stone', 'statue'],
  A: ['carpet', 'altar'],
  q: ['stone', 'torch'],
  I: ['stone', 'pillar'],
  Z: ['stone', 'bones'],
  O: ['stone', 'coffin'],
  X: ['stone', 'chest'],
  E: ['stone', 'door'],
  P: ['stone', 'stairs'],
};

export function buildCrypt(seed: number): MapLayout {
  const g = fromTemplate(CRYPT, CRYPT_LEGEND, seed);
  g.webs(4, (x, y) => g.is(x, y, 'stone'));
  return g.toLayout();
}

// ---------- Festung ----------

function towerProps(g: Grid): void {
  // Halle: Tafel, Thron, Säulen, Kamine.
  for (let x = 12; x <= 16; x++) {
    g.prop('table', x, 12);
    if (x !== 14) {
      g.prop('chair', x, 11);
      g.prop('chair', x, 13, 2);
    }
  }
  g.prop('throne', 14, 11);
  g.prop('pillar', 10, 12);
  g.prop('pillar', 18, 12);
  g.prop('campfire', 9, 13);
  g.prop('campfire', 19, 13);
  g.prop('torch', 13, 14);
  g.prop('torch', 15, 14);
  // Schlafgemach links, Waffenkammer rechts.
  g.prop('bed', 9, 6);
  g.prop('bed', 9, 8);
  g.prop('chest', 13, 6);
  g.prop('rug', 11, 7);
  g.prop('torch', 12, 6);
  g.prop('shelf', 15, 6);
  g.prop('shelf', 16, 6);
  g.prop('crate', 15, 9);
  g.prop('barrel', 16, 9);
  g.prop('chest', 18, 9);
  g.prop('stairs', 19, 6);
  // Ecktürme.
  g.prop('stairs', 4, 23);
  g.prop('barrel', 6, 23);
  g.prop('crate', 6, 22);
  g.prop('stairs', 24, 23);
  g.prop('chest', 22, 23);
  g.prop('barrel', 22, 22);
  // Hof.
  g.prop('well', 10, 21);
  g.prop('torch', 13, 23);
  g.prop('torch', 15, 23);
  g.prop('torch', 13, 17);
  g.prop('torch', 15, 17);
  for (const [x, y] of [
    [4, 5],
    [5, 5],
    [4, 6],
    [24, 5],
    [24, 6],
    [23, 5],
  ] as const)
    g.prop(g.chance(0.5) ? 'crate' : 'barrel', x, y);
  g.prop('table', 18, 20);
  g.prop('barrel', 19, 21);
  g.prop('crate', 20, 21);
  g.prop('campfire', 18, 22);
  g.prop('bones', 5, 12);
  g.prop('crate', 4, 15);
  g.prop('barrel', 24, 15);
}

export function buildTower(seed: number): MapLayout {
  const g = new Grid(29, 30, 'grass', seed);
  g.rect(2, 2, 25, 24, 'wall'); // Ringmauer, 2 dick
  g.rect(4, 4, 21, 20, 'cobble'); // Hof
  g.rect(7, 4, 15, 13, 'wall'); // Bergfried
  g.rect(9, 6, 11, 9, 'stone');
  g.rect(9, 10, 11, 1, 'wall');
  g.rect(14, 6, 1, 4, 'wall');
  g.set(11, 10, 'stone');
  g.set(17, 10, 'stone');
  g.rect(14, 15, 1, 2, 'stone');
  // Ecktürme unten.
  g.rect(4, 19, 4, 1, 'wall');
  g.rect(7, 19, 1, 5, 'wall');
  g.set(5, 19, 'stone');
  g.rect(4, 20, 3, 4, 'stone');
  g.rect(21, 19, 4, 1, 'wall');
  g.rect(21, 19, 1, 5, 'wall');
  g.set(23, 19, 'stone');
  g.rect(22, 20, 3, 4, 'stone');
  // Tor und Weg.
  g.rect(14, 24, 1, 2, 'cobble');
  g.rect(13, 26, 3, 4, 'dirt');
  for (const [x, y] of [
    [11, 10],
    [17, 10],
    [14, 16],
    [5, 19],
    [23, 19],
    [14, 24],
  ] as const)
    if (!g.door(x, y)) throw new Error(`tower door ${x},${y}`);
  towerProps(g);
  // Außen: Bäume, Büsche.
  const outside = (x: number, y: number) => g.is(x, y, 'grass') && g.solidAround4(x, y) === 0;
  g.scatter('tree', 10, outside);
  g.scatter('bush', 8, outside);
  return g.toLayout();
}
