import { MAX_WALLS, type GridPlacement, type Scene } from '@vtt/shared';
import { create } from 'zustand';
import { assetUrl, withQuery } from '../api';
import { findGrid } from './grid';
import { toGray, type Gray } from './gray';
import { bestSensitivity, openProposals, placementOf } from './proposal';
import { findWalls, type Segment } from './walls';

/** Längste Bildseite beim Suchen von Raster und Wänden (Pixel). */
const GRID_EDGE = 2048;
const WALL_EDGE = 1600;
/** Ein Feld wird zum Suchen der Wände höchstens so groß (Pixel). */
const WALL_CELL = 40;
/** Übliche Feldgröße fertiger Karten (Pixel). */
const USUAL_GRID = 70;
/** Kurz warten, damit „Suche …“ erscheint, bevor die Rechnung den Browser beschäftigt. */
const PAINT_MS = 30;

export interface ScanOptions {
  /** null = passend zum Bild wählen. */
  sensitivity: number | null;
  light: boolean;
  thin: boolean;
}

interface MapScan {
  status: 'busy' | 'ready' | 'failed';
  /** Szene und Kartenbild, zu denen der Vorschlag gehört. */
  key: string;
  options: ScanOptions;
  /** Tatsächlich benutzte Empfindlichkeit. */
  sensitivity: number;
  /** Gefundene Wände (Kartenpixel). */
  found: Segment[];
  /** Gelöschtes je Schritt. */
  removed: Segment[][];
  /** Raster im Bild, das wahrscheinlichste zuerst. */
  grids: GridPlacement[];
  /** Gewählte Größe aus `grids` (null = keins gefunden). */
  gridSize: number | null;
}

const EMPTY: MapScan = {
  status: 'busy',
  key: '',
  options: { sensitivity: null, light: false, thin: false },
  sensitivity: 50,
  found: [],
  removed: [],
  grids: [],
  gridSize: null,
};

/** Vorschlag aus dem Kartenbild (nur im Browser der SL, bis sie ihn übernimmt). */
export const useMapScan = create<MapScan>(() => EMPTY);

export const chosenGrid = (s: Pick<MapScan, 'grids' | 'gridSize'>): GridPlacement | null =>
  s.grids.find((g) => g.gridSize === s.gridSize) ?? null;

const keyOf = (scene: Scene) => `${scene.id}|${scene.mapAssetId}|${scene.gridType}`;

/** Was gerade zu sehen und zu übernehmen ist. */
export function proposalsFor(s: MapScan, scene: Scene): Segment[] {
  return s.key === keyOf(scene) ? openProposals(s.found, s.removed.flat(), scene) : [];
}

export function removeProposals(list: Segment[]): void {
  if (list.length) useMapScan.setState((s) => ({ removed: [...s.removed, list] }));
}

export const restoreProposals = (): void =>
  useMapScan.setState((s) => ({ removed: s.removed.slice(0, -1) }));

let loaded: { key: string; image: HTMLImageElement } | null = null;
/** Nummer der laufenden Suche; ältere brechen ab. */
let run = 0;

/** Laufende Suche verwerfen und das Bild freigeben. */
export function stopScan(): void {
  run++;
  loaded = null;
}

type MapImage = Pick<Scene, 'mapWidth' | 'mapHeight'> & { mapAssetId: string };

/** Kartenbild, höchstens so groß, wie die Suche es braucht. */
export function scanImageUrl({ mapAssetId, mapWidth, mapHeight }: MapImage): string {
  const params = new URLSearchParams();
  if (Math.max(mapWidth, mapHeight) > GRID_EDGE) params.set('max', String(GRID_EDGE));
  return withQuery(assetUrl(mapAssetId), params);
}

async function loadImage(map: MapImage): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = scanImageUrl(map);
  await image.decode();
  return image;
}

/** Wahrscheinlichstes Raster eines Kartenbilds, das noch keine Szene hat; null = keins erkennbar. */
export async function suggestGrid(map: MapImage): Promise<GridPlacement | null> {
  const image = await loadImage(map);
  return gridsIn(image, { ...map, gridType: 'square', gridSize: USUAL_GRID })[0] ?? null;
}

/** Kartenbild verkleinert als Graustufen; `scale` = Bildpixel je Kartenpixel. */
function sample(
  image: HTMLImageElement,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  scale: number,
): Gray {
  const w = Math.max(1, Math.round(scene.mapWidth * scale));
  const h = Math.max(1, Math.round(scene.mapHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas 2d context unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  return toGray(ctx.getImageData(0, 0, w, h).data, w, h);
}

function gridsIn(
  image: HTMLImageElement,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight' | 'gridType' | 'gridSize'>,
): GridPlacement[] {
  // Gesucht werden nur Quadrate.
  if (scene.gridType === 'hex') return [];
  const long = Math.max(scene.mapWidth, scene.mapHeight);
  const short = Math.min(scene.mapWidth, scene.mapHeight);
  const scale = Math.min(1, GRID_EDGE / long);
  return findGrid(sample(image, scene, scale), 10 * scale, scene.gridSize * scale)
    .map((g) => placementOf({ size: g.size / scale, x: g.x / scale, y: g.y / scale }, long, short))
    .filter((g) => g !== null);
}

/** Kartenbild durchsuchen; `patch` ändert vorher Einstellungen oder die gewählte Feldgröße. */
export async function scanMap(
  scene: Scene,
  patch: Partial<ScanOptions> & { gridSize?: number } = {},
): Promise<void> {
  const mine = ++run;
  const { gridSize: wanted, ...options } = patch;
  const key = keyOf(scene);
  useMapScan.setState((s) => {
    const base = s.key === key ? s : { ...EMPTY, key };
    return {
      ...base,
      status: 'busy',
      options: { ...base.options, ...options },
      gridSize: wanted ?? base.gridSize,
    };
  });
  try {
    const known = loaded?.key === key || useMapScan.getState().grids.length > 0;
    const image =
      loaded?.key === key
        ? loaded.image
        : await loadImage({ ...scene, mapAssetId: scene.mapAssetId! });
    await new Promise((done) => setTimeout(done, PAINT_MS));
    if (mine !== run) return;
    loaded = { key, image };
    if (!known) {
      const grids = gridsIn(image, scene);
      useMapScan.setState({ grids, gridSize: grids[0]?.gridSize ?? null });
    }
    const s = useMapScan.getState();
    const { light, thin } = s.options;
    const cell = chosenGrid(s)?.gridSize ?? scene.gridSize;
    const long = Math.max(scene.mapWidth, scene.mapHeight);
    const scale = Math.min(1, WALL_CELL / cell, WALL_EDGE / long);
    const img = sample(image, scene, scale);
    const scan = { cell: cell * scale, light, thin };
    const sensitivity = s.options.sensitivity ?? bestSensitivity(img, scan);
    const found = findWalls(img, { ...scan, sensitivity, limit: MAX_WALLS })
      .map((w) => w.map((v) => Math.round(v / scale)) as Segment)
      .filter(([x1, y1, x2, y2]) => x1 !== x2 || y1 !== y2);
    useMapScan.setState({ status: 'ready', sensitivity, found });
  } catch (e) {
    if (mine !== run) return;
    console.error('map scan failed', e);
    useMapScan.setState({ status: 'failed', found: [] });
  }
}
