import sharp from 'sharp';
import type { Fog, Scene } from '@vtt/shared';

/**
 * Kartenbild für Spieler mit eingebranntem Nebel: verdeckte Bereiche werden schwarz.
 * So verrät auch das heruntergeladene Bild nichts, was unter dem Nebel liegt.
 */

/** Speicher-Cache für fertige Bilder (Bytes, nicht Anzahl). */
const CACHE_MAX_BYTES = 64 * 1024 * 1024;
/** Höchstens so viele Bilder gleichzeitig berechnen (sharp braucht viel RAM). */
const MAX_PARALLEL = 2;

const cache = new Map<string, Buffer>();
let cacheBytes = 0;
const pending = new Map<string, Promise<Buffer>>();
let running = 0;
const queue: (() => void)[] = [];

/** Koordinate fürs SVG: endlich und begrenzt (kein „1e+21“). */
const coord = (v: number) => Math.max(-1e6, Math.min(1e6, v)).toFixed(1);

/** Pinselstrich als runde Linie; ein einzelner Tupfer als Kreis. */
function brushSvg(pts: string[], radius: number, fill: string): string {
  const r = coord(radius);
  if (pts.length === 1) {
    const [x, y] = pts[0]!.split(',');
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  }
  return `<polyline points="${pts.join(' ')}" fill="none" stroke="${fill}" stroke-width="${coord(2 * radius)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/**
 * SVG-Maske in Bildpixeln: weiß = sichtbar, schwarz = verdeckt (spätere Form gewinnt).
 * Formen in Kartenkoordinaten, per `scale` aufs Bild gebracht (auch Pinsel bei sx ≠ sy exakt).
 * `evenodd` wie `pointInPolygon`, damit Bild und Figuren-Sichtbarkeit übereinstimmen.
 */
export function fogMaskSvg(
  fog: Fog,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  w: number,
  h: number,
): string {
  const sx = w / scene.mapWidth;
  const sy = h / scene.mapHeight;
  const polys = fog.shapes
    .map((s) => {
      const pts: string[] = [];
      for (let i = 0; i + 1 < s.points.length; i += 2)
        pts.push(`${coord(s.points[i]!)},${coord(s.points[i + 1]!)}`);
      const fill = s.op === 'reveal' ? '#fff' : '#000';
      if (s.brush) return brushSvg(pts, s.brush, fill);
      return `<polygon points="${pts.join(' ')}" fill="${fill}" fill-rule="evenodd"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/><g transform="scale(${sx.toFixed(6)} ${sy.toFixed(6)})">${polys}</g></svg>`;
}

/** Dekodierte, auf Schwarz geplättete Karte (Rohpixel). Dekodieren kostet bei großen Karten Sekunden. */
interface Base {
  file: string;
  data: Buffer;
  width: number;
  height: number;
  channels: 3;
}
/** Nur Karten bis zu dieser Pixelzahl im Speicher halten (40 MP ≈ 120 MB roh). */
const BASE_MAX_PIXELS = 40_000_000;
/** Rohbild wird nach so langer Nichtnutzung freigegeben. */
const BASE_IDLE_MS = 5 * 60_000;
let base: Base | null = null;
let baseTimer: ReturnType<typeof setTimeout> | null = null;

function keepBase(b: Base): void {
  base = b;
  if (baseTimer) clearTimeout(baseTimer);
  baseTimer = setTimeout(() => (base = null), BASE_IDLE_MS);
  baseTimer.unref();
}

async function loadBase(file: string): Promise<Base> {
  if (base?.file === file) {
    keepBase(base);
    return base;
  }
  // Erst auf Schwarz plätten: auch der Alphakanal darf unter dem Nebel nichts verraten.
  const { data, info } = await sharp(file)
    .flatten({ background: '#000000' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const b: Base = { file, data, width: info.width, height: info.height, channels: 3 };
  if (info.width * info.height <= BASE_MAX_PIXELS) keepBase(b);
  return b;
}

/** Gibt das zwischengespeicherte Rohbild frei (Tests, Herunterfahren). */
export function clearFogCache(): void {
  base = null;
  cache.clear();
  cacheBytes = 0;
}

async function render(file: string, fog: Fog, scene: Scene): Promise<Buffer> {
  const b = await loadBase(file);
  const mask = Buffer.from(fogMaskSvg(fog, scene, b.width, b.height));
  // JPEG statt WebP: Bild ist ohnehin deckend, kodiert bei großen Karten mehrfach schneller.
  return sharp(b.data, { raw: { width: b.width, height: b.height, channels: b.channels } })
    .composite([{ input: mask, blend: 'multiply' }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => queue.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    queue.shift()?.();
  }
}

function remember(key: string, buf: Buffer): void {
  cache.set(key, buf);
  cacheBytes += buf.length;
  for (const [k, v] of cache) {
    if (cacheBytes <= CACHE_MAX_BYTES) break;
    cache.delete(k);
    cacheBytes -= v.length;
  }
}

/** Vernebeltes Kartenbild (Cache je Datei + vollständigem Nebelstand). */
export function foggedMap(file: string, fog: Fog, scene: Scene): Promise<Buffer> {
  const key = `${file}|${scene.mapWidth}x${scene.mapHeight}|${JSON.stringify(fog.shapes)}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit);
  }
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const p = limited(() => render(file, fog, scene))
    .then((buf) => {
      remember(key, buf);
      return buf;
    })
    .finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}
