import type { TileKind } from './layout';
import type { Grid, Rect } from './samples-kit';

/**
 * Gänge fürs Zufallsverlies: kürzester Weg durch den Fels, der andere Räume meidet und nie an einer
 * Raumwand entlangläuft. So hat jeder Raum nur schmale Eingänge, in die eine Tür passt.
 */

/** Abstand der Räume: je ein Feld Wand und dazwischen Platz für einen Gang. */
export const ROOM_GAP = 3;

const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

const COST = {
  dig: 2,
  /** Vorhandenen Gang mitbenutzen. */
  reuse: 1,
  /** Neuer Eingang in einen Raum. */
  entry: 6,
  turn: 3,
  /** Neben einem vorhandenen Gang her: ergäbe breite Schneisen. */
  beside: 8,
} as const;

/** Untergrund, durch den gegraben wird. */
export interface Terrain {
  tile: TileKind;
  /** Aufpreis je Richtungswechsel. */
  turn: number;
  /** Aufpreis je Feld (ganze Zahlen); leer = überall gleich. */
  hardness: readonly number[];
}
const EVEN: Terrain = { tile: 'stone', turn: COST.turn, hardness: [] };

export class Paths {
  /** Raum je Feld, -1 = keiner. */
  private readonly roomOf: Int16Array;
  readonly corridor = new Set<number>();

  constructor(
    private readonly g: Grid,
    private readonly rooms: readonly Rect[],
    private readonly terrain: Terrain = EVEN,
  ) {
    this.roomOf = new Int16Array(g.w * g.h).fill(-1);
    rooms.forEach((r, i) => {
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++) this.roomOf[y * g.w + x] = i;
    });
  }

  private readonly around = (c: number): number[] => {
    const x = c % this.g.w;
    const y = Math.floor(c / this.g.w);
    return DIRS.map(([dx, dy]) => [x + dx, y + dy] as const)
      .filter(([nx, ny]) => this.g.inside(nx, ny))
      .map(([nx, ny]) => ny * this.g.w + nx);
  };

  /** Räume, an deren Wand dieses Feld liegt. */
  private walls(c: number): number[] {
    if (this.roomOf[c] !== -1) return [];
    return this.around(c)
      .map((n) => this.roomOf[n]!)
      .filter((r) => r >= 0);
  }

  /** Gangfelder, die in Raum `i` führen. */
  entries(i: number): number[] {
    return [...this.corridor].filter((c) => this.walls(c).includes(i));
  }

  /** Kosten des Schritts von `c` nach `n`; null = verboten. */
  private step(c: number, n: number, from: number, to: number): number | null {
    const room = this.roomOf[n]!;
    if (room === to) return COST.reuse;
    if (room !== -1) return null;
    const x = n % this.g.w;
    const y = Math.floor(n / this.g.w);
    if (x < 1 || y < 1 || x >= this.g.w - 1 || y >= this.g.h - 1) return null;
    const walls = this.walls(n);
    if (walls.some((r) => r !== from && r !== to)) return null;
    const here = this.walls(c);
    if (walls.some((r) => here.includes(r))) return null;
    if (this.corridor.has(n)) return COST.reuse;
    const beside = this.around(n).some((m) => m !== c && this.corridor.has(m));
    const dig = COST.dig + (this.terrain.hardness[n] ?? 0);
    return dig + (walls.length ? COST.entry : 0) + (beside ? COST.beside : 0);
  }

  /** Gang von Raum `from` nach `to` graben. */
  connect(from: number, to: number): void {
    const cells = this.g.w * this.g.h;
    const dist = new Float64Array(cells * 4).fill(Infinity);
    const prev = new Int32Array(cells * 4).fill(-1);
    // Kleine ganzzahlige Kosten: ein Fach je Entfernung statt einer Prioritätsliste.
    const buckets: number[][] = [];
    const push = (state: number, d: number, back: number) => {
      if (d >= dist[state]!) return;
      dist[state] = d;
      prev[state] = back;
      (buckets[d] ??= []).push(state);
    };
    const r = this.rooms[from]!;
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++)
        for (let dir = 0; dir < 4; dir++) push((y * this.g.w + x) * 4 + dir, 0, -1);
    for (let d = 0; d < buckets.length; d++)
      for (const state of buckets[d] ?? []) {
        if (dist[state] !== d) continue;
        const c = state >> 2;
        if (this.roomOf[c] === to) return this.dig(state, prev);
        const x = c % this.g.w;
        const y = Math.floor(c / this.g.w);
        DIRS.forEach(([dx, dy], dir) => {
          if (!this.g.inside(x + dx, y + dy)) return;
          const n = (y + dy) * this.g.w + x + dx;
          const cost = this.step(c, n, from, to);
          if (cost === null) return;
          push(n * 4 + dir, d + cost + (dir === (state & 3) ? 0 : this.terrain.turn), state);
        });
      }
  }

  private dig(end: number, prev: Int32Array): void {
    for (let s = end; s >= 0; s = prev[s]!) {
      const c = s >> 2;
      if (this.roomOf[c] !== -1) continue;
      this.g.set(c % this.g.w, Math.floor(c / this.g.w), this.terrain.tile);
      this.corridor.add(c);
    }
  }
}
