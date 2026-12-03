import type { MapLayout } from './layout';
import { Grid, type Rect, regions } from './samples-kit';

/** Außen- und Naturkarten, alle zufällig aus dem Samen. */

const ring8 = (g: Grid, x: number, y: number, pred: (x: number, y: number) => boolean) => {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && pred(x + dx, y + dy)) n++;
  return n;
};

// ---------- Höhle ----------

function caveShape(g: Grid): void {
  // Wühler gräbt Gänge und gelegentlich Kammern, danach glätten.
  const target = Math.floor(g.w * g.h * 0.36);
  let x = Math.floor(g.w / 2);
  let y = Math.floor(g.h / 2);
  let dug = 0;
  const dig = (cx: number, cy: number) => {
    if (cx > 0 && cy > 0 && cx < g.w - 1 && cy < g.h - 1 && g.is(cx, cy, 'rock')) {
      g.set(cx, cy, 'cave');
      dug++;
    }
  };
  let dir = 0;
  for (let step = 0; dug < target && step < 20000; step++) {
    if (g.chance(0.25)) dir = g.int(0, 3);
    const [dx, dy] = (
      [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ] as const
    )[dir]!;
    x = Math.max(2, Math.min(g.w - 3, x + dx));
    y = Math.max(2, Math.min(g.h - 3, y + dy));
    dig(x, y);
    if (g.chance(0.5)) dig(x + dy, y + dx);
    if (g.chance(0.03))
      g.blob(x, y, g.int(2, 3), 'cave', (a, b) => a < 1 || b < 1 || a > g.w - 2 || b > g.h - 2);
  }
  for (let it = 0; it < 2; it++) {
    const next = g.cells.map((k, i) => {
      const cx = i % g.w;
      const cy = Math.floor(i / g.w);
      if (cx === 0 || cy === 0 || cx === g.w - 1 || cy === g.h - 1) return 'rock' as const;
      const n = ring8(g, cx, cy, (a, b) => !g.is(a, b, 'cave'));
      return n >= 6 ? ('rock' as const) : n <= 3 ? ('cave' as const) : k;
    });
    next.forEach((k, i) => (g.cells[i] = k));
  }
  const regs = regions(g, (x, y) => g.is(x, y, 'cave')).sort((a, b) => b.length - a.length);
  for (const reg of regs.slice(1)) for (const c of reg) g.cells[c] = 'rock';
}

export function buildCave(seed: number): MapLayout {
  let g = new Grid(36, 26, 'rock', seed);
  for (let attempt = 0; attempt < 8; attempt++) {
    g = new Grid(36, 26, 'rock', seed + attempt * 7919);
    caveShape(g);
    if (g.cells.filter((k) => k === 'cave').length >= 0.3 * g.w * g.h) break;
  }
  const open = (x: number, y: number) => ring8(g, x, y, (a, b) => g.is(a, b, 'cave')) === 8;
  // Wasserbecken.
  for (let p = 0; p < 2; p++) {
    for (let t = 0; t < 50; t++) {
      const x = g.int(3, g.w - 4);
      const y = g.int(3, g.h - 4);
      if (!open(x, y)) continue;
      g.blob(x, y, g.int(1, 2) + 0.5, 'water', (a, b) => !g.is(a, b, 'cave'));
      break;
    }
  }
  const floor = (x: number, y: number) => g.is(x, y, 'cave') && g.free(x, y);
  // Lagerfeuer mit Schlafplätzen.
  for (let t = 0; t < 200; t++) {
    const x = g.int(2, g.w - 3);
    const y = g.int(2, g.h - 3);
    if (!open(x, y) || ring8(g, x, y, (a, b) => g.is(a, b, 'water')) > 0) continue;
    g.prop('campfire', x, y);
    g.prop('rug', x - 1, y + 1, 1);
    g.prop('rug', x + 1, y - 1);
    g.prop('crate', x + 1, y + 1);
    break;
  }
  const byWall = (x: number, y: number) => floor(x, y) && g.solidAround4(x, y) >= 1;
  const deadEnd = (x: number, y: number) => floor(x, y) && g.solidAround4(x, y) >= 3;
  g.scatter('chest', 2, deadEnd);
  g.scatter('boulder', 12, byWall);
  g.scatter('bones', 7, floor);
  g.scatter('boulder', 4, floor);
  g.scatter('bush', 3, byWall);
  g.scatter('crystals', g.int(2, 4), byWall);
  g.scatter('mushrooms', 3, byWall);
  g.scatter('rubble', 3, byWall);
  g.webs(2, floor);
  return g.toLayout();
}

// ---------- Waldlichtung ----------

function forestEdges(g: Grid): void {
  let t = 2;
  const step = () => (t = Math.max(1, Math.min(4, t + g.int(-1, 1))));
  for (let x = 0; x < g.w; x++) g.rect(x, 0, 1, step(), 'forest');
  for (let x = 0; x < g.w; x++) g.rect(x, g.h - step(), 1, 4, 'forest');
  for (let y = 0; y < g.h; y++) g.rect(0, y, step(), 1, 'forest');
  for (let y = 0; y < g.h; y++) g.rect(g.w - step(), y, 4, 1, 'forest');
}

export function buildForest(seed: number): MapLayout {
  const g = new Grid(36, 26, 'grass', seed);
  forestEdges(g);
  for (let i = g.int(4, 6); i > 0; i--)
    g.blob(g.int(5, g.w - 6), g.int(5, g.h - 6), g.int(1, 2) + 0.3, 'forest');
  // Bach von oben nach unten.
  let sx = g.int(Math.floor(g.w * 0.6), Math.floor(g.w * 0.75));
  for (let y = 0; y < g.h; y++) {
    g.set(sx, y, 'water');
    if (g.chance(0.5)) g.set(sx + 1, y, 'water');
    if (g.chance(0.35)) {
      sx += g.chance(0.5) ? -1 : 1;
      g.set(sx, y, 'water');
    }
  }
  // Pfad von links nach rechts, Brücke über den Bach.
  let py = g.int(9, g.h - 11);
  const pathY: number[] = [];
  for (let x = 0; x < g.w; x++) {
    pathY.push(py);
    for (const y of [py - 1, py + 2]) if (g.is(x, y, 'forest')) g.set(x, y, 'grass');
    const wet = g.is(x, py, 'water', 'wood') || g.is(x, py + 1, 'water', 'wood');
    for (const y of [py, py + 1]) g.set(x, y, wet ? 'wood' : 'dirt');
    // Am Bach geradeaus, damit die Brücke ein sauberes Rechteck bleibt.
    let nearWater = false;
    for (let d = -1; d <= 3; d++)
      for (let k = -1; k <= 2; k++) if (g.is(x + d, py + k, 'water', 'wood')) nearWater = true;
    if (x > 2 && !nearWater && g.chance(0.3)) {
      const ny = Math.max(4, Math.min(g.h - 6, py + (g.chance(0.5) ? -1 : 1)));
      g.set(x, ny < py ? ny : ny + 1, g.is(x, ny < py ? ny : ny + 1, 'water') ? 'wood' : 'dirt');
      py = ny;
    }
  }
  const clear = (x: number, y: number) =>
    g.is(x, y, 'grass') && Math.abs(y - pathY[x]!) >= 2 && g.free(x, y);
  // Lichtung mit Lagerfeuer.
  for (let t = 0; t < 200; t++) {
    const cx = g.int(5, g.w - 6);
    const cy = g.int(5, g.h - 6);
    if (Math.abs(cy - pathY[cx]!) < 5) continue;
    let ok = true;
    for (let y = cy - 2; y <= cy + 2; y++)
      for (let x = cx - 2; x <= cx + 2; x++) if (g.is(x, y, 'water', 'dirt', 'wood')) ok = false;
    if (!ok) continue;
    g.blob(cx, cy, 2.6, 'grass', (x, y) => !g.is(x, y, 'forest'));
    g.prop('campfire', cx, cy);
    g.prop('rug', cx - 2, cy, 1);
    g.prop('rug', cx + 2, cy, 1);
    g.prop('boulder', cx, cy + 2);
    g.prop('crate', cx + 1, cy - 2);
    g.prop('barrel', cx + 2, cy - 2);
    break;
  }
  const edge = (x: number, y: number) => clear(x, y) && g.solidAround4(x, y) >= 1;
  g.scatter('tree', 18, edge);
  g.scatter('tree', 10, clear);
  g.scatter('bush', 24, clear);
  g.scatter('boulder', 7, clear);
  g.scatter('boulder', 2, (x, y) => g.is(x, y, 'water') && !g.taken(x, y) && g.walkable(x, y));
  const bank = (x: number, y: number) =>
    clear(x, y) && ring8(g, x, y, (a, b) => g.is(a, b, 'water')) > 0;
  g.scatter('reeds', 5, bank);
  g.scatter('log', 2, clear);
  g.scatter('stump', 3, clear);
  g.scatter('mushrooms', 4, edge);
  return g.toLayout();
}

// ---------- Dorf ----------

function placeHouse(g: Grid, r: Rect, roadY: number): void {
  const floor = g.chance(0.6) ? 'wood' : 'stone';
  g.box(r, 'wall', floor);
  const below = r.y + r.h <= roadY;
  const dx = g.int(r.x + 2, r.x + r.w - 3);
  const dy = below ? r.y + r.h - 1 : r.y;
  g.set(dx, dy, floor);
  g.door(dx, dy);
  // Trampelpfad zur Straße.
  for (let y = below ? dy + 1 : dy - 1; g.is(dx, y, 'grass'); y += below ? 1 : -1)
    g.set(dx, y, 'dirt');
  const inner: Rect = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
  const ix2 = inner.x + inner.w - 1;
  const iy2 = inner.y + inner.h - 1;
  const farY = below ? inner.y : iy2;
  g.prop('bed', inner.x, farY);
  g.prop('chest', inner.x + 1, farY);
  g.prop('shelf', ix2, farY);
  if (floor === 'stone') g.prop('campfire', ix2 - 1, farY);
  else g.prop('barrel', ix2 - 1, farY);
  const ty = inner.y + Math.floor(inner.h / 2);
  const tx = inner.x + Math.floor(inner.w / 2);
  if (!g.nearDoor(tx, ty)) {
    g.prop('table', tx, ty);
    g.prop('chair', tx - 1, ty, 1);
    g.prop('chair', tx + 1, ty, 3);
  }
  g.scatter(
    g.chance(0.5) ? 'crate' : 'barrel',
    1,
    (x, y) => !g.nearDoor(x, y) && g.free(x, y),
    inner,
  );
}

export function buildVillage(seed: number): MapLayout {
  const g = new Grid(40, 30, 'grass', seed);
  const ry = g.int(13, 15);
  const rx = g.int(18, 20);
  g.rect(0, ry, g.w, 2, 'cobble');
  g.rect(rx, 0, 2, g.h, 'cobble');
  g.rect(rx - 4, ry - 3, 10, 8, 'cobble');
  g.prop('fountain', rx, ry);
  // Marktstände am Platz.
  g.prop('table', rx - 3, ry - 2);
  g.prop('crate', rx - 4, ry - 2);
  g.prop('table', rx + 4, ry + 3);
  g.prop('barrel', rx + 5, ry + 3);
  g.prop('crate', rx + 4, ry - 2);
  g.prop('statue', rx - 3, ry + 3);
  const houses: Rect[] = [];
  for (let t = 0; t < 400 && houses.length < 6; t++) {
    const r = { x: g.int(1, g.w - 10), y: g.int(1, g.h - 8), w: g.int(6, 9), h: g.int(5, 7) };
    let ok = r.x + r.w < g.w - 1 && r.y + r.h < g.h - 1;
    for (let y = r.y - 1; ok && y <= r.y + r.h; y++)
      for (let x = r.x - 1; ok && x <= r.x + r.w; x++) if (!g.is(x, y, 'grass')) ok = false;
    if (!ok) continue;
    houses.push(r);
    placeHouse(g, r, ry);
  }
  for (let i = g.int(2, 3); i > 0; i--) {
    const [cx, cy] = g.pick([
      [1, 1],
      [g.w - 2, 1],
      [1, g.h - 2],
      [g.w - 2, g.h - 2],
    ] as const);
    g.blob(cx, cy, g.int(2, 3), 'forest', (x, y) => !g.is(x, y, 'grass'));
  }
  const green = (x: number, y: number) =>
    g.is(x, y, 'grass') && g.free(x, y) && g.solidAround4(x, y) === 0 && !g.nearDoor(x, y);
  g.scatter(
    'well',
    1,
    (x, y) => green(x, y) && ring8(g, x, y, (a, b) => g.is(a, b, 'grass')) === 8,
  );
  g.scatter('tree', 22, green);
  g.scatter('bush', 16, green);
  g.scatter(
    'barrel',
    3,
    (x, y) =>
      g.is(x, y, 'cobble') && g.free(x, y) && ring8(g, x, y, (a, b) => g.is(a, b, 'grass')) >= 3,
  );
  g.scatter('crate', 3, (x, y) => green(x, y) && g.solidAround4(x, y) === 0);
  return g.toLayout();
}

// ---------- Lager in der Ruine ----------

function ruin(g: Grid, r: Rect, keep: number): void {
  for (let y = r.y + 1; y < r.y + r.h - 1; y++)
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) g.set(x, y, g.chance(0.75) ? 'stone' : 'dirt');
  let on = true;
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      const rim = x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;
      if (!rim) continue;
      if (g.chance(on ? 1 - keep : 0.45)) on = !on;
      g.set(x, y, on ? 'wall' : g.chance(0.5) ? 'stone' : 'grass');
    }
}

export function buildCamp(seed: number): MapLayout {
  const g = new Grid(30, 22, 'grass', seed);
  for (let i = 0; i < 5; i++) g.blob(g.int(2, g.w - 3), g.int(2, g.h - 3), g.int(1, 3), 'dirt');
  const main = { x: g.int(2, 4), y: g.int(2, 4), w: g.int(11, 13), h: g.int(8, 10) };
  ruin(g, main, 0.82);
  // Innere Trennwand, halb eingestürzt.
  const mx = main.x + Math.floor(main.w / 2);
  for (let y = main.y + 1; y < main.y + main.h - 1; y++) if (g.chance(0.55)) g.set(mx, y, 'wall');
  const tower = { x: g.int(20, 23), y: g.int(13, 15), w: 5, h: 5 };
  ruin(g, tower, 0.75);
  for (const c of [
    [1, 1],
    [g.w - 2, 1],
    [1, g.h - 2],
  ] as const)
    g.blob(c[0], c[1], g.int(1, 2) + 0.5, 'forest', (x, y) => g.is(x, y, 'wall', 'stone'));
  const inRuin = (x: number, y: number) => g.is(x, y, 'stone');
  g.scatter('pillar', 2, (x, y) => inRuin(x, y) && g.solidAround4(x, y) === 0);
  g.scatter('statue', 1, inRuin);
  g.scatter('boulder', 6, (x, y) => inRuin(x, y) && g.solidAround4(x, y) >= 1);
  g.scatter('bones', 3, inRuin);
  g.scatter('chest', 1, (x, y) => inRuin(x, y) && g.solidAround4(x, y) >= 2);
  // Zeltlager.
  for (let t = 0; t < 300; t++) {
    const cx = g.int(4, g.w - 5);
    const cy = g.int(4, g.h - 5);
    let ok = true;
    for (let y = cy - 3; y <= cy + 3; y++)
      for (let x = cx - 3; x <= cx + 3; x++)
        if (!g.is(x, y, 'grass', 'dirt') || g.taken(x, y)) ok = false;
    if (!ok) continue;
    g.rect(cx - 1, cy - 1, 3, 3, 'dirt');
    g.prop('campfire', cx, cy);
    g.prop('tent', cx - 3, cy - 2);
    g.prop('tent', cx + 3, cy - 2);
    g.prop('rug', cx, cy + 3);
    g.prop('crate', cx + 2, cy + 2);
    g.prop('crate', cx + 3, cy + 2);
    g.prop('barrel', cx + 3, cy + 3);
    g.prop('boulder', cx - 1, cy + 1);
    g.prop('table', cx - 3, cy + 2);
    break;
  }
  const green = (x: number, y: number) => g.is(x, y, 'grass') && g.solidAround4(x, y) === 0;
  g.scatter('tree', 9, green);
  g.scatter('bush', 14, green);
  g.scatter('barrel', 2, (x, y) => g.is(x, y, 'dirt') && g.free(x, y));
  g.scatter('rubble', 4, (x, y) => inRuin(x, y) && g.solidAround4(x, y) >= 1);
  g.scatter('log', 1, green);
  g.scatter('stump', 2, green);
  g.webs(1, inRuin);
  return g.toLayout();
}

// ---------- Küste ----------

export function buildBeach(seed: number): MapLayout {
  const g = new Grid(32, 22, 'grass', seed);
  const base = g.int(19, 22);
  let coast = base;
  let sand = g.int(4, 6);
  const coastAt: number[] = [];
  for (let y = 0; y < g.h; y++) {
    coast = Math.max(base - 3, Math.min(base + 3, coast + g.int(-1, 1)));
    sand = Math.max(3, Math.min(7, sand + g.int(-1, 1)));
    coastAt.push(coast);
    for (let x = 0; x < g.w; x++)
      g.set(x, y, x >= coast ? 'water' : x >= coast - sand ? 'sand' : 'grass');
  }
  let fe = 2;
  for (let y = 0; y < g.h; y++) {
    fe = Math.max(0, Math.min(3, fe + g.int(-1, 1)));
    g.rect(0, y, fe, 1, 'forest');
  }
  // Steg ins Meer.
  const py = g.int(5, g.h - 8);
  const p0 = Math.min(coastAt[py]!, coastAt[py + 1]!) - 2;
  const p1 = Math.min(g.w - 2, Math.max(coastAt[py]!, coastAt[py + 1]!) + 6);
  g.rect(p0, py, p1 - p0 + 1, 2, 'wood');
  g.prop('crate', p1, py);
  g.prop('barrel', p1, py + 1);
  g.prop('barrel', p1 - 1, py);
  // Fischerhütte.
  const hy = py > g.h / 2 ? g.int(2, 4) : g.int(g.h - 9, g.h - 7);
  const hx = g.int(5, 8);
  g.box({ x: hx, y: hy, w: 6, h: 5 }, 'wall', 'wood');
  g.set(hx + 5, hy + 2, 'wood');
  g.door(hx + 5, hy + 2);
  g.prop('bed', hx + 1, hy + 1);
  g.prop('table', hx + 2, hy + 3);
  g.prop('chair', hx + 3, hy + 3);
  g.prop('barrel', hx + 4, hy + 1);
  g.prop('chest', hx + 1, hy + 3);
  // Gezeitentümpel.
  for (let i = 0; i < 2; i++) {
    const y = g.int(2, g.h - 3);
    if (Math.abs(y - py) > 2)
      g.blob(coastAt[y]! - 2, y, 0.8, 'water', (x, yy) => !g.is(x, yy, 'sand'));
  }
  const onSand = (x: number, y: number) => g.is(x, y, 'sand') && g.free(x, y);
  const nearSea = (x: number, y: number) =>
    onSand(x, y) && ring8(g, x, y, (a, b) => g.is(a, b, 'water')) > 0;
  g.scatter('boulder', 5, nearSea);
  g.scatter('boulder', 3, (x, y) => g.is(x, y, 'water') && !g.taken(x, y) && x > coastAt[y]! + 1);
  g.scatter('crate', 2, onSand);
  g.scatter('barrel', 1, onSand);
  g.scatter('bones', 1, onSand);
  g.scatter('chest', 1, onSand);
  g.scatter(
    'campfire',
    1,
    (x, y) => onSand(x, y) && ring8(g, x, y, (a, b) => g.is(a, b, 'sand')) >= 6,
  );
  const green = (x: number, y: number) => g.is(x, y, 'grass') && g.solidAround4(x, y) === 0;
  g.scatter('tree', 9, green);
  g.scatter('bush', 10, green);
  // Boot am Steg, Treibholz, Schilf an den Tümpeln.
  for (const [x, y] of [
    [p1 - 2, py - 1],
    [p1 - 2, py + 2],
    [p1 + 1, py],
  ] as const)
    if (g.is(x, y, 'water') && g.float('boat', x, y, 1)) break;
  g.scatter('log', 1, onSand);
  for (let t = 0, placed = 0; t < 90 && placed < 3; t++) {
    const x = g.int(0, g.w - 1);
    const y = g.int(0, g.h - 1);
    if (g.is(x, y, 'water') && x < coastAt[y]! && g.float('reeds', x, y)) placed++;
  }
  return g.toLayout();
}
