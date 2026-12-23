import type { Gray } from './gray';

/** Gefundenes Quadratraster in Bildpixeln: Feldgröße und Lage einer Ecke. */
export interface FoundGrid {
  size: number;
  x: number;
  y: number;
}

/** So viele Felder muss jede Seite mindestens haben, sonst ist das Raster Zufall. */
const MIN_CELLS = 5;
/** Mindestdeutlichkeit je Richtung und zusammen (Vielfache des Rauschens). */
const MIN_AXIS = 5;
const MIN_BOTH = 14;
/** Einzelne starke Kanten zählen nicht mehr als viele schwache Linien. */
const EDGE_CLAMP = 14;
/** Sehr saubere Bilder haben kaum Rauschen: Sonst gälte jede Spur der Komprimierung als Linie. */
const NOISE_FLOOR = 0.08;
const PEAK_MIN = -1;
const PEAK_MAX = 4;

/** Wie viel Kante quer zur Achse in jeder Spalte (bzw. Zeile) liegt. */
function profile({ w, h, data }: Gray, axis: 'x' | 'y'): Float64Array {
  const n = axis === 'x' ? w : h;
  const lines = axis === 'x' ? h : w;
  const step = axis === 'x' ? 1 : w;
  const stride = axis === 'x' ? w : 1;
  const out = new Float64Array(n);
  for (let l = 0; l < lines; l++) {
    for (let i = 1, p = l * stride + step; i < n - 1; i++, p += step) {
      out[i]! += Math.min(EDGE_CLAMP, Math.abs(data[p + step]! - data[p - step]!));
    }
  }
  return out;
}

const median = (list: number[]): number =>
  list.length ? list.sort((a, b) => a - b)[list.length >> 1]! : 0;

/** Profil glätten, vom Untergrund befreien und in Vielfache des Rauschens umrechnen. */
function peaks(raw: Float64Array): Float64Array {
  const n = raw.length;
  const at = (i: number) => raw[Math.min(n - 1, Math.max(0, i))]!;
  const smooth = raw.map((_, i) => at(i - 1) + at(i) + at(i + 1));
  const reach = 8;
  const flat = smooth.map((v, i) => {
    const around = smooth.slice(Math.max(0, i - reach), i + reach + 1);
    return v - median([...around]);
  });
  const strongest = flat.reduce((a, b) => Math.max(a, b), 1e-6);
  const noise = Math.max(1.4826 * median([...flat].map(Math.abs)), NOISE_FLOOR * strongest);
  return flat.map((v) => Math.min(PEAK_MAX, Math.max(PEAK_MIN, v / noise)));
}

/** Bester Versatz eines Kamms mit Abstand `size`: wie deutlich liegen Linien darauf? */
function comb(line: Float64Array, size: number): { score: number; offset: number } {
  const n = line.length;
  let best = { score: 0, offset: 0 };
  for (let offset = 0; offset < size; offset++) {
    let sum = 0;
    let count = 0;
    for (let v = offset; v < n - 0.5; v += size) {
      const i = Math.round(v);
      // Der Bildrand selbst trägt keine Kante: zählt weder dafür noch dagegen.
      if (i < 2 || i > n - 3) continue;
      sum += line[i]!;
      count++;
    }
    const score = count ? sum / Math.sqrt(count) : 0;
    if (score > best.score) best = { score, offset };
  }
  return best;
}

/** Halbe Dielen oder doppelte Platten passen auch: diese Vielfachen kommen als Auswahl mit. */
const MULTIPLES = [1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4];
/** So viele Felder hat die lange Seite einer Karte üblicherweise. */
const USUAL_CELLS = [12, 60] as const;
const UNUSUAL = 0.5;
/** So nah (Anteil) an der jetzigen Rastergröße gilt ein Fund als deren Bestätigung. */
const SAME_SIZE = 0.03;

/**
 * Rasterlinien (oder Kachelkanten) im Kartenbild suchen: der wahrscheinlichste Fund zuerst, dahinter
 * Vielfache, die ebenfalls passen; leer = kein klares Raster. `hint` = jetzige Rastergröße.
 */
export function findGrid(img: Gray, minSize: number, hint: number): FoundGrid[] {
  const px = peaks(profile(img, 'x'));
  const py = peaks(profile(img, 'y'));
  const min = Math.max(6, minSize);
  const max = Math.min(img.w, img.h) / MIN_CELLS;
  const long = Math.max(img.w, img.h);
  const rate = (size: number): Rated | null => {
    const x = comb(px, size);
    if (x.score < MIN_AXIS) return null;
    const y = comb(py, size);
    const score = x.score + y.score;
    if (y.score < MIN_AXIS || score < MIN_BOTH) return null;
    return { size, x: x.offset, y: y.offset, score };
  };
  let best: Rated | null = null;
  // Schrittweite so fein, dass sich über die ganze Karte weniger als ein Pixel Fehler aufschaukelt.
  for (let size = min; size <= max; size *= 1 + 1 / long) {
    const found = rate(size);
    if (found && (!best || found.score > best.score)) best = found;
  }
  if (!best) return [];
  const { size: base } = refined(best, px, py);
  const weight = ({ size, score }: Rated) => {
    if (Math.abs(size / hint - 1) < SAME_SIZE) return Infinity;
    const cells = long / size;
    return cells >= USUAL_CELLS[0] && cells <= USUAL_CELLS[1] ? score : score * UNUSUAL;
  };
  return MULTIPLES.map((m) => base * m)
    .filter((size) => size >= min && size <= max)
    .map(rate)
    .filter((r) => r !== null)
    .sort((a, b) => weight(b) - weight(a))
    .map((r) => refined(r, px, py));
}

type Rated = FoundGrid & { score: number };

/** Mehrmals nachrechnen: Erst mit der besseren Lage liegen alle Linien mitten im Suchfenster. */
const REFINE_ROUNDS = 4;
const refined = (g: FoundGrid, px: Float64Array, py: Float64Array): FoundGrid =>
  Array.from({ length: REFINE_ROUNDS }).reduce<FoundGrid>((found) => fitted(found, px, py), {
    size: g.size,
    // Pixelmitte liegt einen halben Pixel weiter als ihr Index.
    x: g.x + 0.5,
    y: g.y + 0.5,
  });

/** Größe und Versatz aus den tatsächlich getroffenen Linien (Ausgleichsgerade). */
function fitted(g: FoundGrid, px: Float64Array, py: Float64Array): FoundGrid {
  const fit = (line: Float64Array, offset: number) => {
    const hits: { k: number; at: number; weight: number }[] = [];
    for (let k = 0, v = offset - 0.5; v < line.length - 2; k++, v += g.size) {
      let weight = 0;
      let sum = 0;
      for (let i = Math.max(2, Math.round(v) - 2); i <= Math.round(v) + 2; i++) {
        const p = Math.max(0, line[i] ?? 0);
        weight += p;
        sum += p * i;
      }
      if (weight > 1) hits.push({ k, at: sum / weight + 0.5, weight });
    }
    const total = hits.reduce((s, x) => s + x.weight, 0);
    const mk = hits.reduce((s, x) => s + x.k * x.weight, 0) / total;
    const ma = hits.reduce((s, x) => s + x.at * x.weight, 0) / total;
    const kk = hits.reduce((s, x) => s + x.weight * (x.k - mk) ** 2, 0);
    const ka = hits.reduce((s, x) => s + x.weight * (x.k - mk) * (x.at - ma), 0);
    return { mk, ma, kk, ka };
  };
  const x = fit(px, g.x);
  const y = fit(py, g.y);
  const spread = x.kk + y.kk;
  const size = spread > 0 ? (x.ka + y.ka) / spread : g.size;
  return { size, x: x.ma - x.mk * size, y: y.ma - y.mk * size };
}
