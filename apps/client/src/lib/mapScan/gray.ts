/** Helligkeitsbild (0–255) der Karte, Zeile für Zeile. */
export interface Gray {
  w: number;
  h: number;
  data: Uint8Array;
}

/** RGBA-Pixel in Helligkeit umrechnen; durchsichtig zählt als schwarz (Leere um die Karte). */
export function toGray(rgba: ArrayLike<number>, w: number, h: number): Gray {
  const data = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    const lum = 0.299 * rgba[p]! + 0.587 * rgba[p + 1]! + 0.114 * rgba[p + 2]!;
    data[i] = Math.round((lum * rgba[p + 3]!) / 255);
  }
  return { w, h, data };
}

export const inverted = (g: Gray): Gray => ({ ...g, data: g.data.map((v) => 255 - v) });

/** Weichzeichnen mit einem Quadrat von 2·r+1 Pixeln: Grasbüschel und Körnung verschwinden. */
export function blurred({ w, h, data }: Gray, r: number): Gray {
  const pass = (src: Uint8Array, n: number, step: number, lines: number, stride: number) => {
    const out = new Uint8Array(src.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => src[l * stride + Math.min(n - 1, Math.max(0, i)) * step]!;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        out[l * stride + i * step] = Math.round(sum / (2 * r + 1));
        sum += at(i + r + 1) - at(i - r);
      }
    }
    return out;
  };
  return { w, h, data: pass(pass(data, w, 1, h, w), h, w, w, 1) };
}

/** Auf halbe Größe verkleinern. */
export function halved({ w, h, data }: Gray): Gray {
  const W = w >> 1;
  const H = h >> 1;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * 2 * w + x * 2;
      out[y * W + x] = (data[i]! + data[i + 1]! + data[i + w]! + data[i + w + 1]!) >> 2;
    }
  return { w: W, h: H, data: out };
}
