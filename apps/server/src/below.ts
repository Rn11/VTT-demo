import { createHash } from 'node:crypto';
import sharp from 'sharp';
import {
  darkSight,
  darkView,
  floorBelow,
  fogShapeReach,
  inDarkZone,
  inObscurer,
  obscurers,
  inSightLine,
  isDarkBurned,
  isRevealed,
  openingRect,
  openingsOf,
  seesInDark,
  sightReach,
  tokensBelow,
  transferDown,
  type Below,
  type DarkView,
  type Fog,
  type Rect,
  type Region,
  type Scene,
  type Token,
} from '@vtt/shared';
import {
  circleSvg,
  cachedImage,
  fitInside,
  fogShapesSvg,
  litSvg,
  polygonSvg,
  seenSvg,
} from './fogmap';
import { knownToken } from './knowledge';
import { playerDarkView, withRevealedLights } from './sight';
import { eyesOf, type Viewer } from './visibility';

/*
 * Blick durch Öffnungen im Boden auf das Stockwerk darunter. Alles hier ist schon gefiltert: Das
 * Bild enthält nur, was in der Öffnung liegt, oben im Blickfeld und unten aufgedeckt und beleuchtet
 * ist; Figuren ebenso. Wände unten halten Licht auf, aber nicht den Blick von oben.
 */

/** Größte Kante des Ausschnitts in Bildpixeln. */
const MAX_EDGE = 2048;
/** Höhere Dunkelheit (bis zum Einbrennen) nimmt der unteren Karte so viel Helligkeit. */
const DIM_FACTOR = 0.7;

export interface BelowSource {
  scenes: () => readonly Scene[];
  tokens: (scene: Scene) => readonly Token[];
}

/** Alles, was den Ausschnitt eines Betrachters bestimmt. */
interface Cutout {
  scene: Scene;
  floor: Scene;
  openings: Region[];
  rect: Rect;
  /** Nebel und magische Dunkelheit gelten (nur Spieler). */
  fogs: boolean;
  /** Blickfeld auf der oberen Szene (null = nicht eingeschränkt). */
  upper: Pick<DarkView, 'eyes' | 'walls' | 'blind'> | null;
  /** Licht unten (null = SL oder heller Tag). */
  lower: DarkView | null;
}

/** Unten sichtbar genug, um Licht zu werfen oder gesehen zu werden (niemand spürt durch die Decke). */
const plain = (t: Token): boolean =>
  !t.hidden && (t.ownerPlayerId !== null || !t.conditions.includes('invisible'));

/** Ausgangslage eines Betrachters; null = keine Öffnung oder nichts darunter. */
function look(viewer: Viewer, scene: Scene, src: BelowSource) {
  const isGm = viewer.role === 'gm';
  const openings = openingsOf(scene, isGm);
  if (!openings.length || !scene.level) return null;
  const floor = floorBelow(src.scenes(), scene);
  if (!floor) return null;
  const tokens = src.tokens(floor);
  const upper =
    viewer.role === 'player' && isDarkBurned(scene)
      ? playerDarkView(scene, src.tokens(scene), eyesOf(viewer))
      : null;
  // Licht von Figuren im Nebel zählt nicht (wie auf der eigenen Karte): Es verriete sie.
  // Ebenso das von Figuren in einer Nebelwolke.
  const clouds = obscurers(floor);
  const shining = (t: Token): boolean =>
    plain(t) &&
    (t.ownerPlayerId !== null ||
      (isRevealed(floor.fog, t.x, t.y) && !inObscurer(clouds, t, floor.gridSize)));
  const lower =
    isGm || floor.darkness <= 0
      ? null
      : darkView(withRevealedLights(floor), tokens.filter(shining), '');
  const rect = floor.mapAssetId ? openingRect(openings, scene, floor) : null;
  return { scene, floor, openings, tokens, upper, lower, rect, isGm };
}

type Look = NonNullable<ReturnType<typeof look>>;

function visibleTokens({ scene, floor, openings, tokens, upper, lower, isGm }: Look) {
  const above = upper && darkSight({ ...upper, lights: [] }, sightReach(scene));
  const light = lower && isDarkBurned(floor) ? darkSight(lower, sightReach(floor)) : null;
  const fogs = isGm ? null : { above: obscurers(scene), below: obscurers(floor) };
  // Unbekannte Gegner bleiben auch von oben unbekannt.
  const known = isGm ? tokens : tokens.map((t) => knownToken(t, t, () => null));
  return tokensBelow(openings, scene, floor, known, (t, at) => {
    if (isGm) return true;
    if (!plain(t) || !isRevealed(scene.fog, at.x, at.y) || !isRevealed(floor.fog, t.x, t.y))
      return false;
    if (inDarkZone(scene, at.x, at.y) || inDarkZone(floor, t.x, t.y)) return false;
    if (
      fogs &&
      (inObscurer(fogs.above, at, scene.gridSize) || inObscurer(fogs.below, t, floor.gridSize))
    )
      return false;
    if (above && !inSightLine(above, at.x, at.y)) return false;
    return !light || t.light > 0 || seesInDark(light, t.x, t.y, (t.size * floor.gridSize) / 2);
  });
}

function cutoutOf(l: Look): Cutout | null {
  if (!l.rect) return null;
  const { scene, floor, openings, rect, upper, lower } = l;
  const sight = upper && { eyes: upper.eyes, walls: upper.walls, blind: upper.blind };
  return { scene, floor, openings, rect, fogs: !l.isGm, upper: sight, lower };
}

/** Ausschnitt in Koordinaten der unteren Karte. */
function viewOnFloor({ scene, floor, rect }: Cutout): Rect {
  const k = transferDown(scene, floor);
  return {
    x: rect.x * k.scale + k.x,
    y: rect.y * k.scale + k.y,
    w: rect.w * k.scale,
    h: rect.h * k.scale,
  };
}

type Circle = { x: number; y: number; r: number };

const touches = (view: Rect, c: Circle): boolean =>
  Math.hypot(
    c.x - Math.max(view.x, Math.min(view.x + view.w, c.x)),
    c.y - Math.max(view.y, Math.min(view.y + view.h, c.y)),
  ) <= c.r;

/** Nur Nebelformen, die in den Ausschnitt reichen. */
function fogIn(fog: Fog, view: Rect): string {
  const shapes = fog.shapes.filter((s) => {
    const xs = s.points.filter((_, i) => i % 2 === 0);
    const ys = s.points.filter((_, i) => i % 2 === 1);
    const pad = fogShapeReach(s);
    return (
      Math.min(...xs) - pad <= view.x + view.w &&
      Math.max(...xs) + pad >= view.x &&
      Math.min(...ys) - pad <= view.y + view.h &&
      Math.max(...ys) + pad >= view.y
    );
  });
  return fogShapesSvg({ ...fog, shapes });
}

/** Maske: SVG-Formen auf einfarbigem Grund. */
interface MaskBody {
  body: string;
  background: string;
}

/**
 * Masken in Koordinaten der unteren Karte. `shape` schneidet aus (Öffnung, Nebel, magische Dunkelheit
 * und Blickfeld oben), `shade` schwärzt nur (Nebel und Dunkelheit unten). Was den Ausschnitt nicht
 * berührt, fehlt: Der Schlüssel verriete sonst, dass sich anderswo etwas tut.
 */
function maskBodies(c: Cutout): { shape: MaskBody[]; shade: MaskBody[] } {
  const { scene, floor, rect, upper, lower, fogs } = c;
  const view = viewOnFloor(c);
  const mask = (body: string, background = '#000'): MaskBody => ({ body, background });
  const black = (zones: readonly Circle[]): string =>
    `<g fill="#000">${zones.map(circleSvg).join('')}</g>`;
  // Formen der oberen Karte auf die untere übertragen.
  const k = transferDown(scene, floor);
  const fromAbove = (body: string): string =>
    `<g transform="translate(${k.x} ${k.y}) scale(${k.scale.toFixed(6)})">${body}</g>`;
  const shape = [mask(fromAbove(white(c.openings.map((r) => polygonSvg(r.points)).join(''))))];
  if (fogs && scene.fog.enabled) shape.push(mask(fromAbove(fogIn(scene.fog, rect))));
  const zonesAbove = fogs ? scene.darkZones.filter((z) => touches(rect, z)) : [];
  if (zonesAbove.length) shape.push(mask(fromAbove(black(zonesAbove)), '#fff'));
  const seen = upper && seenSvg(upper, scene);
  if (seen !== null) shape.push(mask(fromAbove(white(seen))));
  const shade: MaskBody[] = [];
  if (fogs && floor.fog.enabled) shade.push(mask(fogIn(floor.fog, view)));
  if (lower) {
    const lights = lower.lights.filter((l) => touches(view, l));
    shade.push(mask(white(litSvg({ ...lower, lights })), ambient(floor)));
  }
  const zonesBelow = fogs ? floor.darkZones.filter((z) => touches(view, z)) : [];
  if (zonesBelow.length) shade.push(mask(black(zonesBelow), '#fff'));
  return { shape, shade };
}

/** Grundhelligkeit der unteren Karte ohne Lichtquelle. */
function ambient(floor: Scene): string {
  const v = isDarkBurned(floor) ? 0 : Math.round(255 * (1 - floor.darkness * DIM_FACTOR));
  return `rgb(${v},${v},${v})`;
}

/** Schlüssel für Bild-Adresse und Cache: ändert sich nur, wenn das Bild anders aussieht. */
function cutoutKey(c: Cutout): string {
  const { mapAssetId, mapWidth, mapHeight } = c.floor;
  const parts = [mapAssetId, mapWidth, mapHeight, c.rect, viewOnFloor(c), maskBodies(c)];
  return createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 22);
}

/** Was dieser Betrachter durch die Öffnungen seiner Szene sieht (null = nichts). */
export function belowFor(viewer: Viewer, scene: Scene, src: BelowSource): Below | null {
  const l = look(viewer, scene, src);
  if (!l) return null;
  const cutout = cutoutOf(l);
  return {
    sceneId: scene.id,
    map: cutout && { key: cutoutKey(cutout), rect: cutout.rect },
    tokens: visibleTokens(l),
  };
}

type Mask = { input: Buffer; blend: 'multiply' };

const white = (body: string): string => `<g fill="#fff" fill-rule="evenodd">${body}</g>`;

/** Untere Karte im Ausschnitt, unverhüllt (Rohpixel): Beim Wandern von Licht ändern sich nur Masken. */
interface Crop {
  key: string;
  data: Buffer;
  w: number;
  h: number;
}
/** Höchstens so viele Ausschnitte im Speicher (je bis zu 12 MB). */
const CROPS_MAX = 3;
let crops: Crop[] = [];

async function loadCrop(file: string, floor: Scene, view: Rect): Promise<Crop> {
  const key = JSON.stringify([file, floor.mapWidth, floor.mapHeight, view]);
  const known = crops.find((c) => c.key === key);
  if (known) return known;
  const meta = await sharp(file).metadata();
  const [px, py] = [meta.width / floor.mapWidth, meta.height / floor.mapHeight];
  const left = Math.min(meta.width - 1, Math.max(0, Math.round(view.x * px)));
  const top = Math.min(meta.height - 1, Math.max(0, Math.round(view.y * py)));
  const width = Math.min(meta.width - left, Math.max(1, Math.round(view.w * px)));
  const height = Math.min(meta.height - top, Math.max(1, Math.round(view.h * py)));
  const [w, h] = fitInside(width, height, MAX_EDGE);
  const data = await sharp(file)
    .extract({ left, top, width, height })
    .resize(w, h, { fit: 'fill' })
    .flatten({ background: '#000000' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer();
  const crop = { key, data, w, h };
  crops = [crop, ...crops.filter((c) => c.key !== key)].slice(0, CROPS_MAX);
  return crop;
}

async function render(file: string, c: Cutout): Promise<Buffer> {
  const view = viewOnFloor(c);
  const { data, w, h } = await loadCrop(file, c.floor, view);
  const layer = ({ body, background }: MaskBody): Mask => ({
    blend: 'multiply',
    input: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" preserveAspectRatio="none"><rect x="${view.x}" y="${view.y}" width="${view.w}" height="${view.h}" fill="${background}"/>${body}</svg>`,
    ),
  });
  const bodies = maskBodies(c);
  const shape = bodies.shape.map(layer);
  const raw = { width: w, height: h, channels: 3 as const };
  const alpha = await sharp({ create: { ...raw, background: '#fff' } })
    .composite(shape)
    .extractChannel(0)
    .raw()
    .toBuffer();
  // Auch die Farbe wird ausgeschnitten: Unter durchsichtigen Pixeln darf nichts stehen.
  const color = await sharp(data, { raw })
    .composite([...shape, ...bodies.shade.map(layer)])
    .removeAlpha()
    .raw()
    .toBuffer();
  return sharp(color, { raw })
    .joinChannel(alpha, { raw: { width: w, height: h, channels: 1 } })
    .webp({ quality: 85 })
    .toBuffer();
}

/** Bild zum Blick nach unten; null = für diesen Betrachter gibt es keins. */
export function belowImage(
  viewer: Viewer,
  scene: Scene,
  src: BelowSource,
  fileOf: (assetId: string) => string | null,
): Promise<Buffer> | null {
  const l = look(viewer, scene, src);
  const cutout = l && cutoutOf(l);
  const file = cutout && fileOf(cutout.floor.mapAssetId!);
  if (!cutout || !file) return null;
  return cachedImage(`below|${file}|${cutoutKey(cutout)}`, () => render(file, cutout));
}
