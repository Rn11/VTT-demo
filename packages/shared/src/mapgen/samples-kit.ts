import {
  type LayoutDoor,
  type MapLayout,
  type Prop,
  type PropKind,
  type TileKind,
  TILE_KINDS,
  seededRandom,
  tileChar,
} from './layout';

/**
 * Baukasten für die Beispielkarten: veränderbares Raster nur während des Bauens, am Ende
 * entsteht ein unveränderlicher MapLayout. Alles hängt nur am Samen (deterministisch).
 */

export const normSeed = (s: number): number => Math.abs(Math.floor(s)) % 2147483647 || 1;

const DIRS4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Mittleres Feld. */
export const middle = (r: Rect) => ({
  x: r.x + Math.floor(r.w / 2),
  y: r.y + Math.floor(r.h / 2),
});

/** Zufallswahl ohne Raster, gleicher Samen = gleiche Wahl. */
export function seededDice(seed: number) {
  const rnd = seededRandom(normSeed(seed));
  return {
    chance: (p: number) => rnd() < p,
    shuffle: <T>(arr: readonly T[]): T[] => shuffled(arr, rnd),
  };
}

function shuffled<T>(arr: readonly T[], rnd: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export class Grid {
  readonly cells: TileKind[];
  readonly doors: LayoutDoor[] = [];
  readonly props: Prop[] = [];
  readonly rnd: () => number;
  private readonly used = new Set<number>();

  constructor(
    readonly w: number,
    readonly h: number,
    fill: TileKind,
    readonly seed: number,
  ) {
    this.cells = new Array<TileKind>(w * h).fill(fill);
    this.rnd = seededRandom(seed);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  get(x: number, y: number): TileKind | null {
    return this.inside(x, y) ? this.cells[y * this.w + x]! : null;
  }
  is(x: number, y: number, ...kinds: TileKind[]): boolean {
    const k = this.get(x, y);
    return k !== null && kinds.includes(k);
  }
  set(x: number, y: number, k: TileKind): void {
    if (this.inside(x, y)) this.cells[y * this.w + x] = k;
  }
  rect(x: number, y: number, w: number, h: number, k: TileKind): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, k);
  }
  /** Rahmen aus `wall`, innen `floor`. */
  box(r: Rect, wall: TileKind, floor: TileKind): void {
    this.rect(r.x, r.y, r.w, r.h, wall);
    this.rect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, floor);
  }
  /** Fest (Rand zählt nicht als fest, wie in layoutWalls/doorDirection). */
  solid(x: number, y: number): boolean {
    const k = this.get(x, y);
    return k !== null && TILE_KINDS[k].solid;
  }
  walkable(x: number, y: number): boolean {
    return this.inside(x, y) && !this.solid(x, y);
  }
  taken(x: number, y: number): boolean {
    return this.used.has(y * this.w + x);
  }
  /** Begehbar, kein Wasser, nichts drauf. */
  free(x: number, y: number): boolean {
    return this.walkable(x, y) && !this.is(x, y, 'water') && !this.taken(x, y);
  }
  solidAround4(x: number, y: number): number {
    return DIRS4.filter(([dx, dy]) => !this.walkable(x + dx, y + dy)).length;
  }
  nearDoor(x: number, y: number): boolean {
    return this.doors.some((d) => Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1);
  }

  int(a: number, b: number): number {
    return a + Math.floor(this.rnd() * (b - a + 1));
  }
  chance(p: number): boolean {
    return this.rnd() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.rnd() * arr.length)]!;
  }
  shuffle<T>(arr: readonly T[]): T[] {
    return shuffled(arr, this.rnd);
  }

  /** Tür in eine 1 Feld breite Lücke; false, wenn das Feld keine passende Lücke ist. */
  door(x: number, y: number): boolean {
    if (!this.walkable(x, y) || this.taken(x, y) || this.nearDoor(x, y)) return false;
    const lr = this.solid(x - 1, y) && this.solid(x + 1, y);
    const ud = this.solid(x, y - 1) && this.solid(x, y + 1);
    if (lr === ud) return false;
    this.doors.push({ x, y, d: lr ? 'h' : 'v' });
    this.used.add(y * this.w + x);
    return true;
  }
  /** Requisite mittig ins Feld; false, wenn belegt oder nicht begehbar. */
  prop(k: PropKind, x: number, y: number, r?: number): boolean {
    if (k === 'torch') return this.torch(x, y);
    if (!this.free(x, y)) return false;
    this.props.push(r ? { k, x: x + 0.5, y: y + 0.5, r } : { k, x: x + 0.5, y: y + 0.5 });
    this.used.add(y * this.w + x);
    return true;
  }
  /** Fackel an der Wand: Feld neben fester Kachel, etwas zur Wand gerückt. */
  torch(x: number, y: number): boolean {
    if (!this.free(x, y)) return false;
    const dir = DIRS4.find(([dx, dy]) => this.solid(x + dx, y + dy));
    if (!dir) return false;
    this.props.push({ k: 'torch', x: x + 0.5 + dir[0] * 0.35, y: y + 0.5 + dir[1] * 0.35 });
    this.used.add(y * this.w + x);
    return true;
  }
  /** Requisite aufs Wasser (Boot, Schilf); false, wenn belegt oder fest. */
  float(k: PropKind, x: number, y: number, r?: number): boolean {
    if (!this.walkable(x, y) || this.taken(x, y)) return false;
    this.props.push(r ? { k, x: x + 0.5, y: y + 0.5, r } : { k, x: x + 0.5, y: y + 0.5 });
    this.used.add(y * this.w + x);
    return true;
  }
  /** Spinnennetze in Ecken (zwei feste Nachbarn über Eck), passend gedreht. */
  webs(n: number, ok: (x: number, y: number) => boolean): number {
    // Drehung r: Netz zeichnet nach oben links; r Viertel im Uhrzeigersinn.
    const corners = [
      [-1, -1, 0],
      [1, -1, 1],
      [1, 1, 2],
      [-1, 1, 3],
    ] as const;
    let placed = 0;
    for (let t = 0; t < n * 40 && placed < n; t++) {
      const x = Math.floor(this.rnd() * this.w);
      const y = Math.floor(this.rnd() * this.h);
      if (!ok(x, y)) continue;
      const c = corners.find(([dx, dy]) => this.solid(x + dx, y) && this.solid(x, y + dy));
      if (c && this.prop('web', x, y, c[2])) placed++;
    }
    return placed;
  }
  /** Bis zu n Requisiten auf zufällige Felder, die `ok` erfüllen. */
  scatter(
    k: PropKind,
    n: number,
    ok: (x: number, y: number) => boolean,
    area: Rect = { x: 0, y: 0, w: this.w, h: this.h },
  ): number {
    let placed = 0;
    for (let t = 0; t < n * 30 && placed < n; t++) {
      const x = area.x + Math.floor(this.rnd() * area.w);
      const y = area.y + Math.floor(this.rnd() * area.h);
      if (ok(x, y) && this.prop(k, x, y, k === 'rug' ? this.int(0, 1) : undefined)) placed++;
    }
    return placed;
  }
  /** Weiche Klecksfläche um (cx, cy). */
  blob(
    cx: number,
    cy: number,
    r: number,
    k: TileKind,
    keep?: (x: number, y: number) => boolean,
  ): void {
    const R = Math.ceil(r) + 1;
    for (let y = cy - R; y <= cy + R; y++)
      for (let x = cx - R; x <= cx + R; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r + (this.rnd() - 0.5) * 1.2 && !(keep?.(x, y) ?? false)) this.set(x, y, k);
      }
  }

  toLayout(): MapLayout {
    return {
      v: 1,
      w: this.w,
      h: this.h,
      tiles: this.cells.map(tileChar).join(''),
      doors: [...this.doors],
      props: [...this.props],
      seed: this.seed,
    };
  }
}

/** Zusammenhängende Flächen (4er-Nachbarschaft) aller Felder, die `pred` erfüllen. */
export function regions(g: Grid, pred: (x: number, y: number) => boolean): number[][] {
  const seen = new Set<number>();
  const out: number[][] = [];
  for (let i = 0; i < g.w * g.h; i++) {
    if (seen.has(i) || !pred(i % g.w, Math.floor(i / g.w))) continue;
    const reg: number[] = [];
    const stack = [i];
    seen.add(i);
    while (stack.length) {
      const c = stack.pop()!;
      reg.push(c);
      const cx = c % g.w;
      const cy = Math.floor(c / g.w);
      for (const [dx, dy] of DIRS4) {
        const nx = cx + dx;
        const ny = cy + dy;
        const n = ny * g.w + nx;
        if (g.inside(nx, ny) && !seen.has(n) && pred(nx, ny)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    out.push(reg);
  }
  return out;
}

/** Legende für Schablonen: Zeichen → Boden + optional Requisite/Tür. */
export type Legend = Record<string, readonly [TileKind, (PropKind | 'door')?, number?]>;

const CHAR_KIND = new Map<string, TileKind>(
  (Object.keys(TILE_KINDS) as TileKind[]).map((k) => [TILE_KINDS[k].ch, k]),
);

/** Feste Karte aus ASCII-Zeilen. Wirft bei Tippfehlern (falsche Länge, ungültige Tür). */
export function fromTemplate(rows: readonly string[], legend: Legend, seed: number): Grid {
  const w = rows[0]!.length;
  const g = new Grid(w, rows.length, 'rock', seed);
  const later: [number, number, PropKind | 'door', number | undefined][] = [];
  rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`template row ${y}: ${row.length} != ${w}`);
    [...row].forEach((ch, x) => {
      const tile = CHAR_KIND.get(ch);
      if (tile) return g.set(x, y, tile);
      const entry = legend[ch];
      if (!entry) throw new Error(`template char '${ch}'`);
      g.set(x, y, entry[0]);
      if (entry[1]) later.push([x, y, entry[1], entry[2]]);
    });
  });
  for (const [x, y] of later.filter((l) => l[2] === 'door'))
    if (!g.door(x, y)) throw new Error(`template door ${x},${y}`);
  for (const [x, y, what, r] of later)
    if (what !== 'door' && !g.prop(what, x, y, r))
      throw new Error(`template prop ${what} ${x},${y}`);
  return g;
}
