import { LAYOUT_CELL } from './layout';

/*
 * Weiche Umrisse als SVG-Pfad: Feldraster (1 = drin, 0 = draußen) → bilinear geglättet,
 * mit festem Wertrauschen verbogen → Isolinie bei 0,5 (Marching Squares) → geschlossene,
 * mit Kurven geglättete Linienzüge. Reine Geometrie, keine SVG-Filter: billig im Browser
 * und in sharp/librsvg und überall gleich.
 */

const S = LAYOUT_CELL;
/** Abtastpunkte je Feldkante. */
const STEP = 5;
const D = S / STEP;

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Festes 2D-Wertrauschen (0..1) mit glatter Interpolation, `scale` in Pixeln je Gitterzelle. */
export function valueNoise(seed: number, scale: number): (x: number, y: number) => number {
  const hash = (i: number, j: number): number => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 982451653);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = x / scale;
    const v = y / scale;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = sm(u - i);
    const fv = sm(v - j);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * fu;
    const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * fu;
    return a + (b - a) * fv;
  };
}

export interface ContourOpts {
  /** Stärke der Verbiegung in Feldbreiten (±amp/2). */
  amp: number;
  seed: number;
}

/**
 * Umriss aller Felder mit `inside(x, y)` als Pfad (Füllregel evenodd). Außerhalb der Karte gilt
 * das nächste Randfeld, so laufen Flächen sauber über den Kartenrand hinaus.
 */
export function softOutline(
  w: number,
  h: number,
  inside: (x: number, y: number) => boolean,
  o: ContourOpts,
): string {
  const cell = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cell[y * w + x] = inside(x, y) ? 1 : 0;
  const at = (x: number, y: number) =>
    cell[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  const n1 = valueNoise(o.seed, S * 1.3);
  const n2 = valueNoise(o.seed + 7, S * 0.55);

  // Abtastgitter von -S bis (w+1)·S; äußerster Ring fest 0, damit alle Umrisse sich schließen.
  const NX = (w + 2) * STEP;
  const NY = (h + 2) * STEP;
  const f = new Float32Array((NX + 1) * (NY + 1));
  for (let gy = 0; gy <= NY; gy++)
    for (let gx = 0; gx <= NX; gx++) {
      if (gx === 0 || gy === 0 || gx === NX || gy === NY) continue;
      const px = -S + gx * D;
      const py = -S + gy * D;
      const u = px / S - 0.5;
      const v = py / S - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fu;
      const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fu;
      const base = a + (b - a) * fv;
      // Rauschen nur in Kantennähe, im Innern bleibt die Fläche geschlossen.
      if (base <= 0 || base >= 1) {
        f[gy * (NX + 1) + gx] = base;
        continue;
      }
      const noise = n1(px, py) * 0.7 + n2(px, py) * 0.3 - 0.5;
      f[gy * (NX + 1) + gx] = base + noise * o.amp;
    }
  return tracePaths(f, NX, NY);
}

/** Marching Squares bei 0,5 → Liniensegmente → geschlossene Züge → geglätteter Pfad. */
function tracePaths(f: Float32Array, NX: number, NY: number): string {
  const W1 = NX + 1;
  const val = (gx: number, gy: number) => f[gy * W1 + gx]!;
  const pts = new Map<number, [number, number]>();
  // Kanten-ids: waagerecht (gx,gy)→(gx+1,gy) = 2·idx, senkrecht (gx,gy)→(gx,gy+1) = 2·idx+1.
  const point = (id: number): number => {
    if (pts.has(id)) return id;
    const idx = id >> 1;
    const gx = idx % W1;
    const gy = (idx - gx) / W1;
    const [bx, by] = id & 1 ? [gx, gy + 1] : [gx + 1, gy];
    const a = val(gx, gy);
    const b = val(bx, by);
    const t = (0.5 - a) / (b - a);
    pts.set(id, [-S + (gx + (bx - gx) * t) * D, -S + (gy + (by - gy) * t) * D]);
    return id;
  };
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };
  for (let gy = 0; gy < NY; gy++)
    for (let gx = 0; gx < NX; gx++) {
      const tl = val(gx, gy) > 0.5 ? 1 : 0;
      const tr = val(gx + 1, gy) > 0.5 ? 1 : 0;
      const br = val(gx + 1, gy + 1) > 0.5 ? 1 : 0;
      const bl = val(gx, gy + 1) > 0.5 ? 1 : 0;
      const c = tl * 8 + tr * 4 + br * 2 + bl;
      if (c === 0 || c === 15) continue;
      const T = point((gy * W1 + gx) * 2);
      const B = point(((gy + 1) * W1 + gx) * 2);
      const L = point((gy * W1 + gx) * 2 + 1);
      const R = point((gy * W1 + gx + 1) * 2 + 1);
      const mid = (val(gx, gy) + val(gx + 1, gy) + val(gx + 1, gy + 1) + val(gx, gy + 1)) / 4 > 0.5;
      switch (c) {
        case 1:
        case 14:
          link(L, B);
          break;
        case 2:
        case 13:
          link(B, R);
          break;
        case 3:
        case 12:
          link(L, R);
          break;
        case 4:
        case 11:
          link(T, R);
          break;
        case 6:
        case 9:
          link(T, B);
          break;
        case 7:
        case 8:
          link(L, T);
          break;
        case 5:
          if (mid) {
            link(L, T);
            link(B, R);
          } else {
            link(L, B);
            link(T, R);
          }
          break;
        case 10:
          if (mid) {
            link(L, B);
            link(T, R);
          } else {
            link(L, T);
            link(B, R);
          }
          break;
      }
    }
  let d = '';
  const seen = new Set<number>();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    let prev = -1;
    let cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      loop.push(cur);
      const nb = links.get(cur)!;
      const next = nb[0] !== prev ? nb[0]! : nb[1]!;
      prev = cur;
      cur = next;
    }
    if (loop.length >= 3) d += smoothLoop(loop.map((id) => pts.get(id)!));
  }
  return d;
}

/** Geschlossener Zug durch die Kantenmitten, Ecken als Kontrollpunkte (quadratische Kurven). */
function smoothLoop(p: [number, number][]): string {
  const m = (a: [number, number], b: [number, number]) =>
    `${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`;
  let d = `M${m(p[p.length - 1]!, p[0]!)}`;
  for (let i = 0; i < p.length; i++) {
    const c = p[i]!;
    d += `Q${r1(c[0])} ${r1(c[1])} ${m(c, p[(i + 1) % p.length]!)}`;
  }
  return d + 'Z';
}
