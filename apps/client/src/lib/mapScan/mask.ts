import type { Gray } from './gray';

/** Schwarzweißbild: 1 = Wand oder Fels. */
export interface Mask {
  w: number;
  h: number;
  on: Uint8Array;
}

/** Trennt dunkle von hellen Pixeln (Otsu); dazu die Ränder der Verteilung. */
function levels(data: Uint8Array): { low: number; split: number; high: number } {
  const hist = new Float64Array(256);
  for (const v of data) hist[v]!++;
  const total = data.length;
  let all = 0;
  for (let v = 0; v < 256; v++) all += v * hist[v]!;
  let count = 0;
  let sum = 0;
  let best = -1;
  let first = 127;
  let last = 127;
  let low = 0;
  let high = 255;
  for (let v = 0; v < 256; v++) {
    const before = count;
    count += hist[v]!;
    sum += v * hist[v]!;
    if (before <= total * 0.005 && count > total * 0.005) low = v;
    if (before <= total * 0.97 && count > total * 0.97) high = v;
    if (count === 0 || count === total) continue;
    const between = (all * count - sum * total) ** 2 / (count * (total - count));
    if (between > best * (1 + 1e-9)) {
      best = between;
      first = v;
    }
    // Zwischen zwei klaren Helligkeiten sind alle Schwellen gleich gut: die Mitte nehmen.
    if (between >= best * (1 - 1e-9)) last = v;
  }
  return { low, split: (first + last) / 2, high };
}

/**
 * Dunkles als Wand markieren. `sensitivity` 0–100: 50 nimmt die natürliche Grenze zwischen dunkel
 * und hell, weniger nur das Dunkelste, mehr auch Mittleres.
 */
export function darkMask(img: Gray, sensitivity: number): Mask {
  const { low, split, high } = levels(img.data);
  const s = Math.min(100, Math.max(0, sensitivity)) / 50;
  const limit = s <= 1 ? low + (split - low) * s : split + (high - split) * (s - 1);
  return { w: img.w, h: img.h, on: img.data.map((v) => (v <= limit ? 1 : 0)) };
}

/** Alles entfernen, worin kein Quadrat von `size` Pixeln Platz hat (Rasterlinien, Schraffur). */
export function withoutThin({ w, h, on }: Mask, size: number): Mask {
  // Summentabelle: Anzahl gesetzter Pixel links oberhalb.
  const W = w + 1;
  const total = (src: Uint8Array) => {
    const sum = new Int32Array(W * (h + 1));
    for (let y = 1; y <= h; y++) {
      let row = 0;
      for (let x = 1; x <= w; x++) {
        row += src[(y - 1) * w + x - 1]!;
        sum[y * W + x] = sum[(y - 1) * W + x]! + row;
      }
    }
    return (x0: number, y0: number, x1: number, y1: number) =>
      sum[y1 * W + x1]! - sum[y0 * W + x1]! - sum[y1 * W + x0]! + sum[y0 * W + x0]!;
  };
  const set = total(on);
  /** Linke obere Ecke jedes Quadrats, das ganz hineinpasst. */
  const fits = new Uint8Array(on.length);
  for (let y = 0; y <= h - size; y++)
    for (let x = 0; x <= w - size; x++)
      if (set(x, y, x + size, y + size) === size * size) fits[y * w + x] = 1;
  const covered = total(fits);
  const out = new Uint8Array(on.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (covered(Math.max(0, x - size + 1), Math.max(0, y - size + 1), x + 1, y + 1) > 0)
        out[y * w + x] = 1;
  return { w, h, on: out };
}

/** Zusammenhängende Flächen mit Wert `value` umkehren, wenn `small` für sie zutrifft. */
export function flipSmall(
  { w, h, on }: Mask,
  value: 0 | 1,
  small: (area: number, width: number, height: number) => boolean,
): Mask {
  const out = on.slice();
  const seen = new Uint8Array(on.length);
  const stack = new Int32Array(on.length);
  const reach = value === 1 ? 8 : 4;
  const steps = [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w].slice(0, reach);
  for (let start = 0; start < on.length; start++) {
    if (seen[start] || on[start] !== value) continue;
    let size = 0;
    stack[size++] = start;
    seen[start] = 1;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    // Der Stapel behält alle besuchten Pixel: Er ist zugleich die Liste der Fläche.
    for (let k = 0; k < size; k++) {
      const i = stack[k]!;
      const x = i % w;
      const y = (i / w) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const d of steps) {
        const j = i + d;
        if (j < 0 || j >= on.length || seen[j] || on[j] !== value) continue;
        if (Math.abs((j % w) - x) > 1) continue;
        seen[j] = 1;
        stack[size++] = j;
      }
    }
    if (small(size, x1 - x0 + 1, y1 - y0 + 1))
      for (let k = 0; k < size; k++) out[stack[k]!] = value ? 0 : 1;
  }
  return { w, h, on: out };
}

/** Bild ringsum um `pad` Pixel erweitern; der Rand setzt sich fort. */
export function padded({ w, h, on }: Mask, pad: number): Mask {
  const W = w + pad * 2;
  const H = h + pad * 2;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = Math.min(h - 1, Math.max(0, y - pad)) * w;
    for (let x = 0; x < W; x++) out[y * W + x] = on[row + Math.min(w - 1, Math.max(0, x - pad))]!;
  }
  return { w: W, h: H, on: out };
}

/**
 * Höchstens `rounds` Pixel je Seite abtragen, ohne Verbindungen zu trennen (Zhang-Suen): Schmale
 * Mauern werden zur Mittellinie, dicker Fels behält eine Fläche. Der äußerste Pixelrand bleibt.
 */
export function thinned({ w, h, on }: Mask, rounds: number): Mask {
  const out = on.slice();
  const around = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  const inside = (i: number) => {
    const x = i % w;
    return x > 0 && x < w - 1 && i >= w && i < w * (h - 1);
  };
  let queue: number[] = [];
  for (let i = 0; i < out.length; i++)
    if (out[i] && inside(i) && around.some((d) => !out[i + d])) queue.push(i);
  const queued = new Uint8Array(out.length);
  for (let round = 0; round < rounds && queue.length; round++) {
    const gone: number[] = [];
    for (const first of [true, false]) {
      const drop = queue.filter((i) => {
        if (!out[i]) return false;
        const n = out[i - w]!;
        const ne = out[i - w + 1]!;
        const e = out[i + 1]!;
        const se = out[i + w + 1]!;
        const s = out[i + w]!;
        const sw = out[i + w - 1]!;
        const o = out[i - 1]!;
        const nw = out[i - w - 1]!;
        const count = n + ne + e + se + s + sw + o + nw;
        if (count < 2 || count > 6) return false;
        const turns =
          (n < ne ? 1 : 0) +
          (ne < e ? 1 : 0) +
          (e < se ? 1 : 0) +
          (se < s ? 1 : 0) +
          (s < sw ? 1 : 0) +
          (sw < o ? 1 : 0) +
          (o < nw ? 1 : 0) +
          (nw < n ? 1 : 0);
        if (turns !== 1) return false;
        return first ? !(n && e && s) && !(e && s && o) : !(n && e && o) && !(n && s && o);
      });
      for (const i of drop) {
        out[i] = 0;
        gone.push(i);
      }
    }
    if (!gone.length) break;
    // Nächste Runde: was noch steht, plus die neu freigelegten Nachbarn.
    const next: number[] = [];
    const add = (i: number) => {
      if (!out[i] || queued[i] || !inside(i)) return;
      queued[i] = 1;
      next.push(i);
    };
    queue.forEach(add);
    for (const i of gone) for (const d of around) add(i + d);
    for (const i of next) queued[i] = 0;
    queue = next;
  }
  return { w, h, on: out };
}

/** Von Flächen nur den Umriss übrig lassen (Linien bleiben). */
export function hollow({ w, h, on }: Mask): Mask {
  const out = new Uint8Array(on.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = y * w; x < w; x++, i++) {
      if (!on[i]) continue;
      const edge =
        (x > 0 && !on[i - 1]) ||
        (x < w - 1 && !on[i + 1]) ||
        (y > 0 && !on[i - w]) ||
        (y < h - 1 && !on[i + w]);
      if (edge) out[i] = 1;
    }
  }
  return { w, h, on: out };
}
