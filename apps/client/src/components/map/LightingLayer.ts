import { Container, Sprite, Texture } from 'pixi.js';
import {
  blockingWalls,
  cellSet,
  exploredBytes,
  exploredKey,
  type Explored,
  type Rect,
  pointInPolygon,
  visibilityPolygon,
  wallsFor,
  type Scene,
  type Wall,
} from '@vtt/shared';

/** Größte Kantenlänge der Dunkelheits-Textur (Licht ist weich, mehr braucht es nicht). */
const MAX_TEXTURE = 1024;
const DARK_COLOR = '#06050a';
/** Spielleitung sieht durch die Dunkelheit hindurch. */
const GM_FACTOR = 0.5;
/** Flackern höchstens so oft neu zeichnen (ms). */
const FLICKER_MS = 70;
/** Warmer Fackelschein. */
const GLOW_COLOR = 0xffa64d;
const GLOW_ALPHA = 0.32;
/** Spielraum fürs Flackern: Sichtbereich etwas größer als der Lichtkreis berechnen. */
const FLICKER_MAX = 1.06;
/** Raster (Kartenpixel), in dem Sichtlinien beim Bewegen neu berechnet werden. */
const VIEW_STEP = 12;
/** Erkundete, gerade nicht gesehene Bereiche: so viel der Dunkelheit wird weggenommen (dezent). */
export const EXPLORED_LIFT = 0.4;
/** Etwas Rand, damit die Sicht sicher bis in die Kartenecken reicht. */
const REACH_MARGIN = 1.05;

/** Öffnungen im Boden und der Bereich, in dem darunter Karte liegt. */
export interface FloorHoles {
  polygons: readonly number[][];
  rect: Rect;
}

export interface Viewer {
  id: string;
  x: number;
  y: number;
  /** Höhe in Feldern: sieht über niedrige Wände. */
  up?: number;
}

const snap = (v: number) => Math.round(v / VIEW_STEP) * VIEW_STEP;

export interface LightSource {
  id: string;
  x: number;
  y: number;
  /** Helles Licht in Kartenpixeln; dämmriges reicht bis zum Doppelten. */
  bright: number;
  /** Dunkelsicht: kein Schein, kein Flackern. */
  sightOnly?: boolean;
  /** Höhe in Feldern: scheint über niedrige Wände. */
  up?: number;
  /** Farbe des Scheins (sonst warmer Fackelschein). */
  color?: string;
  /** Brennt ruhig, ohne Flackern. */
  steady?: boolean;
}

/** Sanftes, je Lichtquelle versetztes Flackern um 1 (ca. ±4 %). */
export function flicker(id: string, now: number): number {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) % 1000;
  const t = now / 1000 + seed;
  return (
    1 + 0.025 * Math.sin(t * 7.3) + 0.015 * Math.sin(t * 13.1 + 1.7) + 0.01 * Math.sin(t * 23.9)
  );
}

const flickers = (l: LightSource): boolean => !l.sightOnly && !l.steady;

/** Kurzer Fingerabdruck der Wände (Anzahl + Prüfsumme), um Neuberechnungen zu sparen. */
function wallSignature(walls: readonly Wall[]): string {
  let h = 0;
  for (const w of walls) for (const v of w) h = (h * 31 + Math.round((v ?? -1) * 10)) | 0;
  return `${walls.length}:${h}`;
}

function radialTexture(): Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/**
 * Dunkelheit der Szene mit Lichtkreisen der Figuren (Canvas 2D: Licht = Radieren),
 * darunter ein warmer, flackernder Schein.
 */
export class LightingLayer {
  /** Schein unter den Figuren. */
  readonly glow = new Container();
  /** Dunkelheit über den Figuren. */
  readonly dark = new Sprite();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  /** Sichtbereiche der eigenen Figuren aus dem letzten Zeichnen (leer = keine Einschränkung). */
  private sight: number[][] = [];
  private blockers: { walls: unknown; doors: unknown; list: Wall[] } | null = null;
  /** Hilfsfläche für Sichtlinien. */
  private mask = document.createElement('canvas');
  private maskCtx = this.mask.getContext('2d');
  private glowTex: Texture | null = null;
  private glows = new Map<string, Sprite>();
  private key = '';
  private lastDraw = 0;
  private scene: Scene | null = null;
  /** Sichtbereiche je Licht; neu berechnet, wenn Wände oder Position sich ändern. */
  private shadows = new Map<string, { key: string; poly: number[] }>();
  private shadowWalls: readonly Wall[] | null = null;
  private shadowSig = '';
  /** Erkundete Zellen als kleines Bild (1 Pixel je Zelle), weich hochskaliert. */
  private exploredCanvas = document.createElement('canvas');
  private exploredDrawn = '';

  constructor() {
    this.glow.eventMode = 'none';
    this.dark.eventMode = 'none';
    this.dark.visible = false;
  }

  /** Läuft Flackern, für das laufend neu gezeichnet werden muss? */
  animated = false;

  /**
   * Zeichnet neu, wenn sich Szene, Lichter oder Rolle geändert haben bzw. (mit `flickering`)
   * regelmäßig für das Flackern.
   */
  update(
    scene: Scene,
    lights: LightSource[],
    isGm: boolean,
    now: number,
    flickering: boolean,
    /** Eigene Figuren des Spielers: außerhalb ihrer Sicht (Wände, Türen) bleibt es dunkel. */
    viewersIn: readonly Viewer[] = [],
    /**
     * Flackert auch die Dunkelheit? Kostet je Bild die ganze Lichttextur (bis 1024², ~4 MB
     * Upload); bei niedrigerer Grafikqualität flackert nur der billige Schein.
     */
    flickerDark = true,
    /** Mindestabstand zweier Flacker-Bilder (Grafikqualität). */
    flickerMs = FLICKER_MS,
    /** Erkundeter Nebel des Spielers: bleibt gedimmt sichtbar. */
    explored: Explored | null = null,
    /** Öffnungen im Boden: Dort zählt das Licht des Stockwerks darunter (schon im Bild). */
    holes: FloorHoles | null = null,
  ): void {
    // Sicht nur in groben Schritten neu berechnen (Ziehen kostet sonst jedes Bild).
    const viewers = viewersIn.map((v) => ({ ...v, x: snap(v.x), y: snap(v.y) }));
    const on = scene.darkness > 0;
    this.dark.visible = on;
    this.glow.visible = on;
    this.animated = on && flickering && lights.some(flickers);
    if (!on) {
      this.syncGlows([], now, false);
      return;
    }
    const key = `${scene.id}|${scene.darkness}|${isGm}|${scene.mapWidth}x${scene.mapHeight}|${lights
      .map((l) => `${l.id}:${Math.round(l.x)},${Math.round(l.y)},${l.bright},${l.up ?? 0}`)
      .join(
        ';',
      )}|${viewers.map((v) => `${v.id}:${Math.round(v.x)},${Math.round(v.y)},${v.up ?? 0}`).join(';')}|${exploredKey(explored)}|${holes ? JSON.stringify(holes.rect) : ''}`;
    const due = this.animated && now - this.lastDraw >= Math.max(FLICKER_MS, flickerMs);
    const darkFlicker = flickering && flickerDark;
    if (key === this.key && this.scene === scene) {
      if (!due) return;
      this.lastDraw = now;
      if (darkFlicker) this.draw(scene, lights, now, true, viewers, explored, holes);
      this.syncGlows(lights, now, flickering);
      return;
    }
    this.key = key;
    this.scene = scene;
    this.lastDraw = now;
    this.draw(scene, lights, now, darkFlicker, viewers, explored, holes);
    this.dark.alpha = scene.darkness * (isGm ? GM_FACTOR : 1);
    this.syncGlows(lights, now, flickering);
  }

  /** Lichtstufe weich nachziehen: `shown` ist die gerade gezeigte Dunkelheit (0–1). */
  showDarkness(shown: number, isGm: boolean): void {
    this.dark.alpha = shown * (isGm ? GM_FACTOR : 1);
    this.dark.visible = shown > 0;
  }

  private draw(
    scene: Scene,
    lights: LightSource[],
    now: number,
    flickering: boolean,
    viewers: readonly Viewer[],
    explored: Explored | null = null,
    holes: FloorHoles | null = null,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const scale = Math.min(1, MAX_TEXTURE / Math.max(scene.mapWidth, scene.mapHeight));
    const w = Math.max(1, Math.round(scene.mapWidth * scale));
    const h = Math.max(1, Math.round(scene.mapHeight * scale));
    const resized = this.canvas.width !== w || this.canvas.height !== h;
    if (resized) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, scene.mapWidth, scene.mapHeight);
    ctx.fillStyle = DARK_COLOR;
    ctx.fillRect(0, 0, scene.mapWidth, scene.mapHeight);
    ctx.globalCompositeOperation = 'destination-out';
    const blockers = this.blockersFor(scene);
    this.sight = [];
    this.pruneShadows(lights, viewers);
    for (const l of lights) {
      const f = flickering && flickers(l) ? flicker(l.id, now) : 1;
      const outer = l.bright * 2 * f;
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, outer);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.6)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      const poly = this.shadowFor(l, blockers);
      if (poly) {
        // Wände halten das Licht auf: nur im Sichtbereich aufhellen.
        ctx.moveTo(poly[0]!, poly[1]!);
        for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i]!, poly[i + 1]!);
        ctx.closePath();
      } else {
        ctx.arc(l.x, l.y, outer, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (holes) this.cutHoles(holes);
    if (viewers.length && blockers.length) this.hideUnseen(scene, scale, viewers, blockers);
    if (explored) this.liftExplored(explored);
    if (resized || this.dark.texture === Texture.EMPTY) {
      const old = this.dark.texture;
      this.dark.texture = Texture.from(this.canvas);
      if (old !== Texture.EMPTY) old.destroy(true);
    } else {
      this.dark.texture.source.update();
    }
    this.dark.width = scene.mapWidth;
    this.dark.height = scene.mapHeight;
  }

  /** Dunkelheit über den Öffnungen wegnehmen, soweit darunter Karte liegt. */
  private cutHoles({ polygons, rect }: FloorHoles): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.fillStyle = '#000';
    for (const points of polygons) {
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Sichtlinien: alles, was keine eigene Figur sehen kann, wieder ganz abdunkeln. */
  private hideUnseen(
    scene: Scene,
    scale: number,
    viewers: readonly Viewer[],
    blockers: readonly Wall[],
  ): void {
    const ctx = this.ctx;
    const m = this.maskCtx;
    if (!ctx || !m) return;
    this.sight = [];
    if (this.mask.width !== this.canvas.width || this.mask.height !== this.canvas.height) {
      this.mask.width = this.canvas.width;
      this.mask.height = this.canvas.height;
    }
    m.setTransform(scale, 0, 0, scale, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, scene.mapWidth, scene.mapHeight);
    m.fillStyle = DARK_COLOR;
    m.fillRect(0, 0, scene.mapWidth, scene.mapHeight);
    m.globalCompositeOperation = 'destination-out';
    m.fillStyle = '#000';
    // Sicht reicht über die ganze Karte, nur Wände und geschlossene Türen begrenzen sie.
    const reach = (Math.hypot(scene.mapWidth, scene.mapHeight) * REACH_MARGIN) / (2 * FLICKER_MAX);
    for (const v of viewers) {
      const poly = this.shadowFor({ ...v, id: `sight:${v.id}`, bright: reach }, blockers);
      if (!poly) continue;
      this.sight.push(poly);
      m.beginPath();
      m.moveTo(poly[0]!, poly[1]!);
      for (let i = 2; i < poly.length; i += 2) m.lineTo(poly[i]!, poly[i + 1]!);
      m.closePath();
      m.fill();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.mask, 0, 0);
    ctx.restore();
  }

  /** Erkundetes etwas aufhellen (weiche Kanten durch Hochskalieren der Zellen). */
  private liftExplored(e: Explored): void {
    const ctx = this.ctx;
    const key = exploredKey(e);
    const small = this.exploredCanvas;
    if (key !== this.exploredDrawn) {
      small.width = e.cols;
      small.height = e.rows;
      const sctx = small.getContext('2d');
      if (!sctx) return;
      const img = sctx.createImageData(e.cols, e.rows);
      const bytes = exploredBytes(e);
      for (let i = 0; i < e.cols * e.rows; i++) if (cellSet(bytes, i)) img.data[4 * i + 3] = 255;
      sctx.putImageData(img, 0, 0);
      this.exploredDrawn = key;
    }
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = EXPLORED_LIFT;
    ctx.imageSmoothingEnabled = true;
    // Weichzeichnen glättet die Zellstufen (Browser ohne Canvas-Filter: nur hochskaliert).
    const px = e.cell * ctx.getTransform().a;
    if ('filter' in ctx) ctx.filter = `blur(${Math.max(1, px * 0.8).toFixed(1)}px)`;
    ctx.drawImage(small, 0, 0, e.cols * e.cell, e.rows * e.cell);
    ctx.restore();
  }

  /** Wände + geschlossene Türen, nur neu bei geänderten Wänden oder Türen. */
  private blockersFor(scene: Scene): Wall[] {
    const b = this.blockers;
    if (b && b.walls === scene.walls && b.doors === scene.doors) return b.list;
    const list = blockingWalls(scene.walls, scene.doors);
    this.blockers = { walls: scene.walls, doors: scene.doors, list };
    return list;
  }

  /** Zwischenspeicher von Lichtern/Figuren entfernen, die es nicht mehr gibt. */
  private pruneShadows(lights: readonly LightSource[], viewers: readonly Viewer[]): void {
    const live = new Set([...lights.map((l) => l.id), ...viewers.map((v) => `sight:${v.id}`)]);
    for (const id of this.shadows.keys()) if (!live.has(id)) this.shadows.delete(id);
  }

  private shadowFor(l: LightSource, walls: readonly Wall[]): number[] | null {
    if (walls.length === 0) return null;
    if (walls !== this.shadowWalls) {
      // Neue Szene-Daten bringen oft nur eine neue Kopie derselben Wände.
      const sig = wallSignature(walls);
      if (sig !== this.shadowSig) this.shadows.clear();
      this.shadowSig = sig;
      this.shadowWalls = walls;
    }
    const key = `${Math.round(l.x)},${Math.round(l.y)},${l.bright},${l.up ?? 0}`;
    const hit = this.shadows.get(l.id);
    if (hit?.key === key) return hit.poly;
    const poly = visibilityPolygon(l.x, l.y, l.bright * 2 * FLICKER_MAX, wallsFor(walls, l));
    this.shadows.set(l.id, { key, poly });
    return poly;
  }

  private syncGlows(lights: LightSource[], now: number, flickering: boolean): void {
    const seen = new Set<string>();
    for (const l of lights) {
      if (l.sightOnly) continue;
      seen.add(l.id);
      let s = this.glows.get(l.id);
      if (!s) {
        this.glowTex ??= radialTexture();
        s = new Sprite(this.glowTex);
        s.anchor.set(0.5);
        s.blendMode = 'add';
        this.glow.addChild(s);
        this.glows.set(l.id, s);
      }
      s.tint = l.color ?? GLOW_COLOR;
      const f = flickering && flickers(l) ? flicker(l.id, now) : 1;
      // Schein hinter Wänden würde sonst durch die Sichtlinien-Dunkelheit leuchten.
      s.visible = this.sight.length === 0 || this.sight.some((p) => pointInPolygon(p, l.x, l.y));
      s.position.set(l.x, l.y);
      s.width = s.height = l.bright * 3 * f;
      s.alpha = GLOW_ALPHA * (0.85 + (f - 1) * 6);
    }
    for (const [id, s] of this.glows)
      if (!seen.has(id)) {
        s.destroy();
        this.glows.delete(id);
      }
  }

  /** Ausblenden; beim nächsten `update` wird neu gezeichnet. */
  reset(): void {
    this.key = '';
    this.scene = null;
    this.shadows.clear();
    this.shadowWalls = null;
    this.shadowSig = '';
    this.sight = [];
    this.blockers = null;
    this.mask.width = this.mask.height = 0;
    this.exploredCanvas.width = this.exploredCanvas.height = 0;
    this.exploredDrawn = '';
    this.dark.visible = false;
    this.glow.visible = false;
    this.animated = false;
  }

  destroy(): void {
    this.glow.destroy({ children: true });
    this.dark.destroy({ texture: true, textureSource: true });
    this.glowTex?.destroy(true);
    this.canvas.width = this.canvas.height = 0;
    this.mask.width = this.mask.height = 0;
  }
}
