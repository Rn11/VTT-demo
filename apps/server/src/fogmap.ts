import sharp from 'sharp';
import {
  cellSet,
  exploredBytes,
  fogCellPolygons,
  sightReach,
  visibilityPolygon,
  wallsFor,
  type DarkView,
  type Explored,
  type Fog,
  type Scene,
} from '@vtt/shared';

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

/** Rasterfelder als ein Pfad; der feine Rand schließt die Nähte zwischen Nachbarn. */
function cellsSvg(cells: readonly number[][], fill: string): string {
  const d = cells
    .map((c) => {
      const pts: string[] = [];
      for (let i = 0; i + 1 < c.length; i += 2) pts.push(`${coord(c[i]!)} ${coord(c[i + 1]!)}`);
      return `M${pts.join('L')}Z`;
    })
    .join('');
  return `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1"/>`;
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
  const polys = fogShapesSvg(fog);
  const base = fog.enabled ? '#000' : '#fff';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${base}"/><g transform="scale(${sx.toFixed(6)} ${sy.toFixed(6)})">${polys}</g></svg>`;
}

/** Nebelformen in Kartenkoordinaten: weiß = aufgedeckt, schwarz = verdeckt. */
export function fogShapesSvg(fog: Fog): string {
  const shapes = fog.enabled ? fog.shapes : [];
  return shapes
    .map((s) => {
      const pts: string[] = [];
      for (let i = 0; i + 1 < s.points.length; i += 2)
        pts.push(`${coord(s.points[i]!)},${coord(s.points[i + 1]!)}`);
      const fill = s.op === 'reveal' ? '#fff' : '#000';
      if (s.cell) return cellsSvg(fogCellPolygons(s), fill);
      if (s.brush) return brushSvg(pts, s.brush, fill);
      return `<polygon points="${pts.join(' ')}" fill="${fill}" fill-rule="evenodd"/>`;
    })
    .join('');
}

export const polygonSvg = (pts: readonly number[]): string => {
  const out: string[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) out.push(`${coord(pts[i]!)},${coord(pts[i + 1]!)}`);
  return `<polygon points="${out.join(' ')}"/>`;
};

/** Ebene: schwarz, nur die Formen weiß (Kartenkoordinaten, auf w×h skaliert). */
function layerSvg(
  shapes: string,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  w: number,
  h: number,
): string {
  const sx = (w / scene.mapWidth).toFixed(6);
  const sy = (h / scene.mapHeight).toFixed(6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/><g transform="scale(${sx} ${sy})" fill="#fff">${shapes}</g></svg>`;
}

/**
 * Masken als einzelne Ebenen (weiß = sichtbar), die nacheinander multipliziert werden:
 * Nebel, Licht (an Wänden abgeschnitten) und mit Augen die Sichtlinien.
 * Getrennte Ebenen statt SVG-`<mask>`: das rastert bei großen Karten 20-mal schneller.
 */
export function maskLayers(
  fog: Fog,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  w: number,
  h: number,
  dark: DarkView | null = null,
): string[] {
  const out = fog.enabled || !dark ? [fogMaskSvg(fog, scene, w, h)] : [];
  if (!dark) return out;
  out.push(layerSvg(litSvg(dark), scene, w, h));
  const seen = seenSvg(dark, scene);
  if (seen !== null) out.push(layerSvg(seen, scene, w, h));
  return out;
}

export const circleSvg = (c: { x: number; y: number; r: number }): string =>
  `<circle cx="${coord(c.x)}" cy="${coord(c.y)}" r="${coord(c.r)}"/>`;

/** Beleuchtete Bereiche, an Wänden abgeschnitten. */
export const litSvg = (dark: DarkView): string =>
  dark.lights
    .map((c) =>
      dark.walls.length
        ? polygonSvg(visibilityPolygon(c.x, c.y, c.r, wallsFor(dark.walls, c)))
        : circleSvg(c),
    )
    .join('');

/** Sichtbereiche der Augen; null = keine Einschränkung, leer = nichts zu sehen. */
export function seenSvg(
  dark: Pick<DarkView, 'eyes' | 'walls' | 'blind'>,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
): string | null {
  if (dark.blind) return '';
  if (!dark.eyes.length || !dark.walls.length) return null;
  const reach = sightReach(scene);
  return dark.eyes
    .map((e) => polygonSvg(visibilityPolygon(e.x, e.y, reach, wallsFor(dark.walls, e))))
    .join('');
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

/** Zielgröße: höchstens `maxEdge` an der längeren Kante, nie vergrößert. */
export function fitInside(w: number, h: number, maxEdge: number | null): [number, number] {
  const k = maxEdge ? Math.min(1, maxEdge / Math.max(w, h)) : 1;
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/**
 * Erkundete Zellen als Bild w×h (weiß = erkundet), weich hochskaliert wie im Browser.
 * Zellen ragen über den Kartenrand hinaus, daher größer skalieren und zuschneiden.
 */
export async function exploredLayer(
  e: Explored,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  w: number,
  h: number,
): Promise<Buffer> {
  const bytes = exploredBytes(e);
  const px = Buffer.alloc(e.cols * e.rows * 3);
  for (let i = 0; i < e.cols * e.rows; i++) if (cellSet(bytes, i)) px.fill(255, 3 * i, 3 * i + 3);
  const fullW = Math.max(w, Math.ceil((e.cols * e.cell * w) / scene.mapWidth));
  const fullH = Math.max(h, Math.ceil((e.rows * e.cell * h) / scene.mapHeight));
  return sharp(px, { raw: { width: e.cols, height: e.rows, channels: 3 } })
    .resize(fullW, fullH, { fit: 'fill', kernel: 'linear' })
    .extract({ left: 0, top: 0, width: w, height: h })
    .png()
    .toBuffer();
}

type Layer =
  | { input: Buffer; blend: 'multiply' }
  | {
      input: Buffer;
      raw: { width: number; height: number; channels: 3 };
      blend: 'multiply';
    };

/**
 * Masken-Ebenen fürs Kartenbild. Mit erkundetem Nebel: Licht × Sicht wird erst mit dem
 * Erkundeten vereinigt (hellere gewinnt), dann wie gewohnt mit dem Nebel multipliziert.
 */
async function renderLayers(
  fog: Fog,
  scene: Scene,
  w: number,
  h: number,
  dark: DarkView | null,
  explored: Explored | null,
): Promise<Layer[]> {
  const svgs = maskLayers(fog, scene, w, h, dark).map((svg) => ({
    input: Buffer.from(svg),
    blend: 'multiply' as const,
  }));
  if (!dark || !explored) return svgs;
  const fogPart = fog.enabled ? svgs.slice(0, 1) : [];
  const darkPart = fog.enabled ? svgs.slice(1) : svgs;
  const mask = await sharp({ create: { width: w, height: h, channels: 3, background: '#fff' } })
    .composite([
      ...darkPart,
      { input: await exploredLayer(explored, scene, w, h), blend: 'lighten' as const },
    ])
    .removeAlpha()
    .raw()
    .toBuffer();
  return [
    ...fogPart,
    { input: mask, raw: { width: w, height: h, channels: 3 }, blend: 'multiply' as const },
  ];
}

async function render(
  file: string,
  fog: Fog,
  scene: Scene,
  maxEdge: number | null,
  dark: DarkView | null,
  explored: Explored | null,
): Promise<Buffer> {
  const b = await loadBase(file);
  const [w, h] = fitInside(b.width, b.height, maxEdge);
  // Maske gleich in Zielgröße: sharp verkleinert vor dem Überlagern.
  const layers = await renderLayers(fog, scene, w, h, dark, explored);
  // JPEG statt WebP: Bild ist ohnehin deckend, kodiert bei großen Karten mehrfach schneller.
  const img = sharp(b.data, { raw: { width: b.width, height: b.height, channels: b.channels } });
  return (w === b.width && h === b.height ? img : img.resize(w, h))
    .composite(layers)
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

/** Fertiges Bild aus dem Cache; gleichzeitige Anfragen teilen sich eine Berechnung. */
export function cachedImage(key: string, make: () => Promise<Buffer>): Promise<Buffer> {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit);
  }
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const p = limited(make)
    .then((buf) => {
      remember(key, buf);
      return buf;
    })
    .finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/** Vernebeltes Kartenbild (Cache je Datei + vollständigem Nebelstand). */
export function foggedMap(
  file: string,
  fog: Fog,
  scene: Scene,
  maxEdge: number | null = null,
  dark: DarkView | null = null,
  explored: Explored | null = null,
): Promise<Buffer> {
  const fogPart = fog.enabled ? JSON.stringify(fog.shapes) : 'off';
  const exploredPart = dark && explored ? explored.bits : '';
  const key = `${file}|${maxEdge}|${scene.mapWidth}x${scene.mapHeight}|${fogPart}|${JSON.stringify(dark)}|${exploredPart}`;
  return cachedImage(key, () => render(file, fog, scene, maxEdge, dark, explored));
}

/** Verkleinerte Fassung eines Bildes für Geräte mit kleiner Höchst-Texturgröße (gleicher Cache). */
export function resizedImage(file: string, maxEdge: number): Promise<Buffer> {
  const key = `${file}|${maxEdge}|resized`;
  return cachedImage(key, () =>
    sharp(file)
      .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer(),
  );
}
