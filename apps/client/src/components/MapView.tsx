// Pixi ohne eval: nötig, weil die Content-Security-Policy kein 'unsafe-eval' erlaubt.
import 'pixi.js/unsafe-eval';
import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, type FederatedPointerEvent } from 'pixi.js';
import {
  FOG_BRUSH_MAX,
  FOG_BRUSH_MIN,
  darkKey,
  isDarkBurned,
  litCircles,
  fogKey,
  hexCenter,
  hexRadius,
  type Scene,
} from '@vtt/shared';
import { assetUrl } from '../lib/api';
import { clampScale, distance, midpoint, pinchTransform, type PinchStart } from '../lib/pinch';
import { send } from '../lib/socket';
import { isBrushTool, shownSceneId, useGame, type GameState, type MapTool } from '../lib/store';
import { t } from '../i18n';
import { FogLayer } from './map/FogLayer';
import { WeatherLayer } from './map/WeatherLayer';
import { LightingLayer, type LightSource } from './map/LightingLayer';
import { MapToolbar } from './map/MapToolbar';
import { MeasureLayer } from './map/MeasureLayer';
import { renderOnDemand } from './map/renderLoop';
import { DrawController, isDrawTool } from './map/DrawController';
import { PingLayer } from './map/PingLayer';
import { dropTexture, loadTexture, mapTextureLimit } from './map/textures';
import { TokenView } from './map/TokenView';
import { InitiativeBar } from './CombatPanel';
import { SelectedTokenChip } from './map/SelectedTokenChip';
import { MonsterTurn } from './MonsterTurn';
import { Dice3DOverlay } from './Dice3D';
import { CritFlash } from './CritFlash';
import { SceneCurtain } from './SceneCurtain';
import { useMotion } from '../lib/motion';

/** Mindestabstand (Kartenpixel) zwischen zwei Polygonecken bzw. Mindestgröße eines Rechtecks. */
const MIN_SHAPE_STEP = 4;

const fogOp = (tool: MapTool) => (tool.startsWith('fog-reveal') ? 'reveal' : 'hide');
const isFogTool = (tool: MapTool) => tool.startsWith('fog-');
/** Kleinster Abstand zwischen Pinselpunkten (Kartenpixel). */
const BRUSH_MIN_STEP = 6;
/** Punkte je Pinsel-Nachricht (Server erlaubt 400 Koordinaten). */
const BRUSH_MAX_POINTS = 200;
/** Mindestabstand zwischen zwei gesendeten Lineal-Updates (ms). */
const RULER_SEND_MS = 80;
/** So lange nach dem Loslassen werden Positions-Echos der gezogenen Figur ignoriert (ms). */
const DROP_SETTLE_MS = 400;

/**
 * Kartenbild-URL. Spieler bekommen bei Nebel ein serverseitig vernebeltes Bild;
 * `?f=` wechselt mit dem Nebelstand, damit der Browser es neu lädt.
 */
function mapUrl(s: GameState, scene: Scene): string | null {
  if (!scene.mapAssetId) return null;
  const params = new URLSearchParams();
  // Spieler: Nebel und tiefe Dunkelheit brennt der Server ein; der Schlüssel lädt bei Änderung neu.
  if (s.me?.role === 'player') {
    const dark = isDarkBurned(scene)
      ? darkKey(scene, litCircles(scene, Object.values(s.tokens)))
      : '';
    const key = [scene.fog.enabled ? fogKey(scene.fog) : '', dark].filter(Boolean).join('-');
    if (key) params.set('f', key);
  }
  // Zu große Karten verkleinert anfordern, sonst bleibt die Fläche auf schwachen Geräten leer.
  const limit = mapTextureLimit();
  if (Math.max(scene.mapWidth, scene.mapHeight) > limit) params.set('max', String(limit));
  const query = params.toString();
  return query ? `${assetUrl(scene.mapAssetId)}?${query}` : assetUrl(scene.mapAssetId);
}
const baseUrl = (url: string) => url.split('?')[0];

/** Zeichnet ein Hex-Raster (Spitze oben) über die Kartenfläche. */
function drawHexGrid(g: Graphics, w: number, h: number, size: number): void {
  const R = hexRadius(size);
  const rowH = R * 1.5;
  for (let row = 0; row * rowH <= h + R; row++) {
    const cy = row * rowH;
    const offset = row % 2 === 0 ? 0 : size / 2;
    for (let cx = -offset; cx <= w + size; cx += size) {
      // Nur drei Kanten je Feld, die übrigen zeichnen die Nachbarn.
      g.moveTo(cx - size / 2, cy - R / 2)
        .lineTo(cx, cy - R)
        .lineTo(cx + size / 2, cy - R / 2)
        .lineTo(cx + size / 2, cy + R / 2);
    }
  }
}

/* ---------- Karte ---------- */

class MapRenderer {
  private world = new Container();
  private mapLayer = new Container();
  private grid = new Graphics();
  private tokenLayer = new Container();
  private tokens = new Map<string, TokenView>();
  private fog = new FogLayer();
  private lighting = new LightingLayer();
  private weather = new WeatherLayer();
  private preview = new Graphics();
  /** Begonnene Nebelform: Rechteck (Start + aktuelle Ecke) oder Polygonecken. */
  private brush: { op: 'reveal' | 'hide'; radius: number; points: number[] } | null = null;
  private shape: { rect: boolean; points: number[]; cursor: { x: number; y: number } } | null =
    null;
  private sceneKey = '';
  private sceneId: string | null = null;
  private mapAsset: string | null = null;
  private drag: {
    id: string;
    dx: number;
    dy: number;
    /** Startpunkt der Figur (für die Distanzanzeige). */
    sx: number;
    sy: number;
    moved: boolean;
    lastSent: number;
  } | null = null;
  private measureLayer = new MeasureLayer();
  /** Startpunkt des Lineals (Kartenkoordinaten). */
  private ruler: { x: number; y: number } | null = null;
  private draw = new DrawController();
  private pings: PingLayer;
  private lastPing = 0;
  private remoteRulers = new Map<string, MeasureLayer>();
  /** Zeitpunkt des letzten gesendeten Lineal-Updates; 0 = nichts geteilt. */
  private rulerSent = 0;
  private pan: { x: number; y: number; wx: number; wy: number } | null = null;
  private state: GameState | null = null;
  private destroyed = false;
  /** Aktive Finger (Touch) für Zwei-Finger-Zoom. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: PinchStart | null = null;
  /** Szene, deren Figuren schon einmal gezeichnet wurden (danach wird animiert). */
  private tokensShown: string | null = null;
  /** Laufen gerade Figuren-Animationen? */
  private tokenFx = false;
  /** Gerade losgelassene Figur: Server-Echos vom Ziehen eine Weile ignorieren. */
  private dropped: { id: string; until: number } | null = null;

  constructor(private app: Application) {
    this.world.addChild(
      this.mapLayer,
      this.grid,
      this.draw.layer.root,
      this.lighting.glow,
      this.tokenLayer,
      this.lighting.dark,
      this.fog.root,
      this.preview,
      this.measureLayer.root,
    );
    this.fog.root.eventMode = 'none';
    app.stage.addChild(this.world, this.weather.root);
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.stage.on('pointerdown', (e) => this.onBackgroundDown(e));
    app.stage.on('globalpointermove', (e) => this.onMove(e));
    app.stage.on('pointerup', () => this.onUp());
    app.stage.on('pointerupoutside', () => this.onUp());
    app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.pings = new PingLayer(app.ticker);
    this.world.addChild(this.pings.root);
    app.canvas.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('keydown', this.onKey);
    app.canvas.addEventListener('pointerdown', this.onTouchDown);
    app.canvas.addEventListener('pointermove', this.onTouchMove);
    app.canvas.addEventListener('pointerup', this.onTouchEnd);
    app.canvas.addEventListener('pointercancel', this.onTouchEnd);
    app.ticker.add(this.tickTokens);
  }

  private tickTokens = (ticker: { deltaMS: number }): void => {
    const now = performance.now();
    this.draw.layer.setSparkle(!useMotion.getState().reduced);
    this.draw.layer.tick(now);
    let busy = false;
    const zoom = this.world.scale.x;
    for (const v of this.tokens.values()) {
      v.setZoom(zoom);
      busy = v.tick(now, ticker.deltaMS) || busy;
    }
    this.tokenFx = busy;
    this.updateLighting(now);
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    this.weather.set(scene?.weather ?? 'none', !useMotion.getState().reduced);
    this.weather.tick(now, this.app.screen.width, this.app.screen.height);
  };

  /** Lichtquellen folgen den sichtbaren Figuren (auch beim Gleiten und Ziehen). */
  private updateLighting(now: number): void {
    const s = this.state;
    const scene = s && this.sceneId ? s.scenes[this.sceneId] : undefined;
    if (!s || !scene) return;
    const lights: LightSource[] = [];
    if (scene.darkness > 0)
      for (const [id, view] of this.tokens) {
        const tok = s.tokens[id];
        if (!tok || tok.light <= 0) continue;
        const bright = tok.light * scene.gridSize + (tok.size * scene.gridSize) / 2;
        lights.push({ id, x: view.root.x, y: view.root.y, bright });
      }
    this.lighting.update(scene, lights, s.me?.role === 'gm', now, !useMotion.getState().reduced);
  }

  render(s: GameState): void {
    if (this.destroyed) return;
    this.state = s;
    const sceneId = shownSceneId(s);
    const scene = sceneId ? s.scenes[sceneId] : undefined;
    if (!scene) {
      this.clearScene();
      return;
    }
    const key = `${scene.id}|${mapUrl(s, scene)}|${scene.mapWidth}x${scene.mapHeight}|${scene.gridSize}|${scene.gridVisible}|${scene.gridType}`;
    if (key !== this.sceneKey) {
      const first = this.sceneId !== scene.id;
      this.sceneKey = key;
      this.sceneId = scene.id;
      this.drawScene(scene, mapUrl(s, scene));
      if (first) this.fit(scene);
    }
    this.syncTokens(s, scene);
    this.draw.sync(s, scene.id);
    this.syncSignals(s, scene);
    this.fog.update(scene, s.me?.role === 'gm');
    const drawing = isFogTool(s.mapTool);
    const blocking = drawing || s.mapTool === 'ruler' || isDrawTool(s.mapTool);
    this.tokenLayer.eventMode = blocking ? 'none' : 'passive';
    this.app.canvas.style.cursor = blocking ? 'crosshair' : '';
    if (!drawing && (this.shape || this.brush)) this.cancelShape();
  }

  private clearScene(): void {
    this.sceneKey = '';
    this.tokensShown = null;
    this.sceneId = null;
    this.mapLayer.removeChildren().forEach((c) => c.destroy());
    this.grid.clear();
    for (const v of this.tokens.values()) v.destroy();
    this.tokens.clear();
    this.fog.reset();
    this.lighting.reset();
    this.draw.clear();
    this.cancelShape();
  }

  private drawScene(scene: Scene, url: string | null): void {
    const w = scene.mapWidth;
    const h = scene.mapHeight;
    if (this.mapAsset !== url || this.mapLayer.children.length === 0) {
      const sameImage = Boolean(url && this.mapAsset && baseUrl(url) === baseUrl(this.mapAsset));
      const previous = this.mapAsset;
      this.mapAsset = url;
      // Neuer Nebelstand derselben Karte: altes Bild stehen lassen, bis das neue geladen ist.
      if (!sameImage) {
        this.mapLayer.removeChildren().forEach((c) => c.destroy());
        this.mapLayer.addChild(new Graphics().rect(0, 0, w, h).fill('#3a332b'));
      }
      if (url) {
        void loadTexture(url).then((tex) => {
          if (this.mapAsset !== url || this.destroyed) return;
          const sprite = new Sprite(tex);
          sprite.width = w;
          sprite.height = h;
          if (sameImage) this.mapLayer.removeChildren(1).forEach((c) => c.destroy());
          this.mapLayer.addChild(sprite);
          if (previous && previous !== url && previous.includes('?f=')) dropTexture(previous);
        });
      }
    }
    this.grid.clear();
    if (scene.gridVisible && scene.gridType === 'hex') {
      drawHexGrid(this.grid, w, h, scene.gridSize);
      this.grid.stroke({ width: 1, color: '#000000', alpha: 0.35 });
    } else if (scene.gridVisible) {
      const g = scene.gridSize;
      for (let x = 0; x <= w; x += g) this.grid.moveTo(x, 0).lineTo(x, h);
      for (let y = 0; y <= h; y += g) this.grid.moveTo(0, y).lineTo(w, y);
      this.grid.stroke({ width: 1, color: '#000000', alpha: 0.35 });
    }
  }

  private syncTokens(s: GameState, scene: Scene): void {
    const isGm = s.me?.role === 'gm';
    const turnTokenId =
      s.combat.combatants.find((c) => c.id === s.combat.currentId)?.tokenId ?? null;
    const animate = !useMotion.getState().reduced && this.tokensShown === scene.id;
    // Erst animieren, wenn die Figuren der Szene einmal da waren (nicht beim Laden aufploppen).
    if (Object.values(s.tokens).some((t) => t.sceneId === scene.id)) this.tokensShown = scene.id;
    const now = performance.now();
    const seen = new Set<string>();
    for (const tok of Object.values(s.tokens)) {
      if (tok.sceneId !== scene.id) continue;
      seen.add(tok.id);
      let view = this.tokens.get(tok.id);
      const added = !view;
      if (!view) {
        const v = new TokenView();
        view = v;
        this.tokens.set(tok.id, v);
        this.tokenLayer.addChild(v.root);
        v.root.on('pointerdown', (e) => this.onTokenDown(e, tok.id));
      }
      const draggable = this.canDrag(tok.id);
      const ownerColor = tok.ownerPlayerId ? (s.players[tok.ownerPlayerId]?.color ?? null) : null;
      const highlighted = (isGm && s.selectedTokenId === tok.id) || tok.id === turnTokenId;
      const onTurn = s.combat.active && tok.id === turnTokenId;
      view.update(tok, scene.gridSize, highlighted, draggable, ownerColor, {
        onTurn,
        animate,
        motion: !useMotion.getState().reduced,
      });
      // Kurz nach dem Loslassen eintreffende ältere Zwischenstände nicht zurückgleiten lassen.
      const settling = this.dropped?.id === tok.id && now < this.dropped.until;
      if (this.drag?.id !== tok.id && !settling) view.moveTo(tok.x, tok.y, animate && !added);
      if (added && animate) view.appear();
    }
    for (const [id, view] of this.tokens) {
      if (!seen.has(id)) {
        view.destroy();
        this.tokens.delete(id);
      }
    }
  }

  fit(scene: Scene): void {
    const { width, height } = this.app.screen;
    const scale = Math.min(width / scene.mapWidth, height / scene.mapHeight) * 0.95;
    const sc = Math.max(0.05, Math.min(4, scale || 1));
    this.world.scale.set(sc);
    this.world.position.set((width - scene.mapWidth * sc) / 2, (height - scene.mapHeight * sc) / 2);
  }

  /* --- Eingaben --- */

  private canDrag(id: string): boolean {
    const s = this.state;
    const tok = s?.tokens[id];
    if (!s || !tok || tok.locked) return false;
    return (
      s.me?.role === 'gm' || (tok.ownerPlayerId !== null && tok.ownerPlayerId === s.me?.playerId)
    );
  }

  private onTokenDown(e: FederatedPointerEvent, id: string): void {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (this.state?.me?.role === 'gm') useGame.getState().selectToken(id);
    if (!this.canDrag(id)) return;
    const view = this.tokens.get(id)!;
    const p = this.world.toLocal(e.global);
    this.drag = {
      id,
      dx: view.root.x - p.x,
      dy: view.root.y - p.y,
      sx: view.root.x,
      sy: view.root.y,
      moved: false,
      lastSent: 0,
    };
    view.stopGlide();
    view.root.cursor = 'grabbing';
    this.tokenLayer.addChild(view.root); // nach oben holen
  }

  private onBackgroundDown(e: FederatedPointerEvent): void {
    const tool = useGame.getState().mapTool;
    if (isBrushTool(tool) && e.button === 0) {
      this.startBrush(this.world.toLocal(e.global));
      return;
    }
    if (isFogTool(tool) && e.button === 0) {
      this.addShapePoint(tool, this.world.toLocal(e.global));
      return;
    }
    if (tool === 'pan' && e.button === 0 && e.altKey) {
      this.sendPing(e.global.x, e.global.y, e.shiftKey);
      return;
    }
    if (e.button === 0) {
      const p = this.world.toLocal(e.global);
      if (this.draw.down(tool, p.x, p.y, this.world.scale.x)) return;
    }
    if (tool === 'ruler' && e.button === 0) {
      const p = this.world.toLocal(e.global);
      this.ruler = { x: p.x, y: p.y };
      return;
    }
    if (useGame.getState().selectedTokenId && e.button === 0) useGame.getState().selectToken(null);
    this.pan = { x: e.global.x, y: e.global.y, wx: this.world.x, wy: this.world.y };
  }

  private onMove(e: FederatedPointerEvent): void {
    if (this.pinch) return;
    if (this.drag) {
      const view = this.tokens.get(this.drag.id);
      if (!view) return;
      const p = this.world.toLocal(e.global);
      const x = p.x + this.drag.dx;
      const y = p.y + this.drag.dy;
      view.root.position.set(x, y);
      this.drag.moved = true;
      this.showMeasure(this.drag.sx, this.drag.sy, x, y);
      const now = performance.now();
      if (now - this.drag.lastSent > 80) {
        this.drag.lastSent = now;
        send({ type: 'token.move', id: this.drag.id, x: Math.round(x), y: Math.round(y) });
      }
    } else if (isDrawTool(useGame.getState().mapTool)) {
      const p = this.world.toLocal(e.global);
      this.draw.move(p.x, p.y);
      const line = this.draw.templateLine();
      if (line) this.showMeasure(...line);
    } else if (this.ruler) {
      const p = this.world.toLocal(e.global);
      this.showMeasure(this.ruler.x, this.ruler.y, p.x, p.y, true);
    } else if (this.brush) {
      // Loslassen verpasst (z. B. außerhalb des Fensters): Strich beenden.
      if (e.buttons === 0) this.finishBrush();
      else this.extendBrush(this.world.toLocal(e.global));
    } else if (this.shape) {
      const p = this.world.toLocal(e.global);
      this.shape.cursor = { x: p.x, y: p.y };
      this.drawPreview();
    } else if (this.pan) {
      this.world.position.set(
        this.pan.wx + e.global.x - this.pan.x,
        this.pan.wy + e.global.y - this.pan.y,
      );
    }
  }

  private showMeasure(ax: number, ay: number, bx: number, by: number, share = false): void {
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    if (!scene) return;
    this.measureLayer.show(scene, ax, ay, bx, by, this.world.scale.x);
    const now = performance.now();
    if (share && useGame.getState().shareRuler && now - this.rulerSent > RULER_SEND_MS) {
      this.rulerSent = now;
      const r = Math.round;
      send({
        type: 'map.ruler',
        sceneId: scene.id,
        line: { ax: r(ax), ay: r(ay), bx: r(bx), by: r(by) },
      });
    }
  }

  private stopSharedRuler(): void {
    if (!this.rulerSent || !this.sceneId) return;
    this.rulerSent = 0;
    send({ type: 'map.ruler', sceneId: this.sceneId, line: null });
  }

  /* --- Ping und geteilte Lineale --- */

  private syncSignals(s: GameState, scene: Scene): void {
    const p = s.ping;
    if (p && p.n !== this.lastPing) {
      this.lastPing = p.n;
      if (p.sceneId === scene.id) {
        const color = p.from === 'gm' ? '#ebcf86' : (s.players[p.from]?.color ?? '#ffffff');
        this.pings.add(p.x, p.y, color);
        if (p.focus) this.centerOn(p.x, p.y);
      }
    }
    const seen = new Set<string>();
    for (const [from, r] of Object.entries(s.rulers)) {
      if (r.sceneId !== scene.id) continue;
      seen.add(from);
      let layer = this.remoteRulers.get(from);
      if (!layer) {
        layer = new MeasureLayer();
        this.remoteRulers.set(from, layer);
        this.world.addChild(layer.root);
      }
      const { ax, ay, bx, by } = r.line;
      layer.show(scene, ax, ay, bx, by, this.world.scale.x);
    }
    for (const [from, layer] of this.remoteRulers)
      if (!seen.has(from)) {
        layer.destroy();
        this.remoteRulers.delete(from);
      }
  }

  private centerOn(x: number, y: number): void {
    const { width, height } = this.app.screen;
    const sc = this.world.scale.x;
    this.world.position.set(width / 2 - x * sc, height / 2 - y * sc);
  }

  private sendPing(globalX: number, globalY: number, focus: boolean): void {
    if (!this.sceneId) return;
    const p = this.world.toLocal({ x: globalX, y: globalY });
    const isGm = useGame.getState().me?.role === 'gm';
    send({
      type: 'map.ping',
      sceneId: this.sceneId,
      x: Math.round(p.x),
      y: Math.round(p.y),
      focus: isGm && focus,
    });
  }

  private onDoubleClick = (e: MouseEvent): void => {
    const tool = useGame.getState().mapTool;
    if (isFogTool(tool)) {
      this.finishShape();
      return;
    }
    if (tool !== 'pan') return;
    const rect = this.app.canvas.getBoundingClientRect();
    this.sendPing(e.clientX - rect.left, e.clientY - rect.top, e.shiftKey);
  };

  private onUp(): void {
    this.pan = null;
    this.ruler = null;
    this.measureLayer.hide();
    this.stopSharedRuler();
    this.draw.up();
    if (this.shape?.rect) this.finishShape();
    if (this.brush) this.finishBrush();
    const d = this.drag;
    this.drag = null;
    if (!d || !d.moved) return;
    const view = this.tokens.get(d.id);
    const s = this.state;
    const tok = s?.tokens[d.id];
    const scene = this.sceneId ? s?.scenes[this.sceneId] : undefined;
    if (!view || !tok || !scene) return;
    let { x, y } = view.root;
    if (scene.gridVisible && scene.gridType === 'hex') {
      ({ x, y } = hexCenter(x, y, scene.gridSize));
    } else if (scene.gridVisible) {
      const g = scene.gridSize;
      const odd = Math.round(tok.size) % 2 === 1 || tok.size < 1;
      const snap = (v: number) => (odd ? (Math.floor(v / g) + 0.5) * g : Math.round(v / g) * g);
      x = snap(x);
      y = snap(y);
    }
    x = Math.round(x);
    y = Math.round(y);
    view.root.position.set(x, y);
    view.root.cursor = 'grab';
    this.dropped = { id: d.id, until: performance.now() + DROP_SETTLE_MS };
    useGame.getState().moveTokenLocal(d.id, x, y);
    send({ type: 'token.move', id: d.id, x, y });
  }

  /* --- Nebel zeichnen --- */

  private addShapePoint(tool: MapTool, p: { x: number; y: number }): void {
    const rect = tool.endsWith('-rect');
    if (!this.shape) this.shape = { rect, points: [], cursor: { x: p.x, y: p.y } };
    const pts = this.shape.points;
    const n = pts.length;
    const far = n === 0 || Math.hypot(pts[n - 2]! - p.x, pts[n - 1]! - p.y) >= MIN_SHAPE_STEP;
    if (far && (!rect || n === 0)) pts.push(Math.round(p.x), Math.round(p.y));
    this.drawPreview();
  }

  /** Ecken der begonnenen Form inklusive Mauszeiger (Rechteck: vier Ecken). */
  private shapePoints(): number[] {
    const s = this.shape;
    if (!s || s.points.length === 0) return [];
    if (!s.rect) return s.points;
    const [x0, y0] = s.points as [number, number];
    const x1 = Math.round(s.cursor.x);
    const y1 = Math.round(s.cursor.y);
    return [x0, y0, x1, y0, x1, y1, x0, y1];
  }

  private drawPreview(): void {
    const s = this.shape;
    const pts = this.shapePoints();
    this.preview.clear();
    if (!s || pts.length === 0) return;
    const color = fogOp(useGame.getState().mapTool) === 'reveal' ? '#ebcf86' : '#9b2c2c';
    const all = s.rect ? pts : [...pts, s.cursor.x, s.cursor.y];
    this.preview.poly(all, true).fill({ color, alpha: 0.25 }).stroke({ width: 2, color });
  }

  private finishShape = (): void => {
    const s = this.shape;
    const sceneId = this.sceneId;
    const tool = useGame.getState().mapTool;
    const pts = this.shapePoints();
    this.cancelShape();
    if (!s || !sceneId || !isFogTool(tool) || pts.length < 6) return;
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    const tiny =
      Math.max(...xs) - Math.min(...xs) < MIN_SHAPE_STEP ||
      Math.max(...ys) - Math.min(...ys) < MIN_SHAPE_STEP;
    if (tiny) return;
    send({ type: 'fog.update', sceneId, add: { op: fogOp(tool), points: pts } });
  };

  private cancelShape(): void {
    this.shape = null;
    this.brush = null;
    this.preview.clear();
  }

  /* --- Nebel-Pinsel --- */

  private startBrush(p: { x: number; y: number }): void {
    const s = this.state;
    const scene = this.sceneId ? s?.scenes[this.sceneId] : undefined;
    if (!s || !scene) return;
    const radius = Math.min(
      FOG_BRUSH_MAX,
      Math.max(FOG_BRUSH_MIN, (scene.gridSize * s.fogBrush) / 2),
    );
    this.brush = { op: fogOp(s.mapTool), radius, points: [Math.round(p.x), Math.round(p.y)] };
    this.drawBrushPreview();
  }

  private extendBrush(p: { x: number; y: number }): void {
    const b = this.brush;
    if (!b) return;
    const n = b.points.length;
    const step = Math.max(b.radius / 3, BRUSH_MIN_STEP);
    if (Math.hypot(b.points[n - 2]! - p.x, b.points[n - 1]! - p.y) < step) return;
    b.points.push(Math.round(p.x), Math.round(p.y));
    if (b.points.length >= BRUSH_MAX_POINTS * 2) {
      // Langer Strich: Teil schicken, am letzten Punkt weitermachen.
      const last = b.points.slice(-2);
      this.sendBrush(b);
      b.points = last;
    }
    this.drawBrushPreview();
  }

  private finishBrush(): void {
    const b = this.brush;
    this.brush = null;
    this.preview.clear();
    if (b) this.sendBrush(b);
  }

  private sendBrush(b: { op: 'reveal' | 'hide'; radius: number; points: number[] }): void {
    const sceneId = this.sceneId;
    if (!sceneId) return;
    send({ type: 'fog.update', sceneId, add: { op: b.op, points: b.points, brush: b.radius } });
  }

  private drawBrushPreview(): void {
    const b = this.brush;
    this.preview.clear();
    if (!b) return;
    const color = b.op === 'reveal' ? '#ebcf86' : '#9b2c2c';
    const [x0, y0] = b.points as [number, number];
    if (b.points.length === 2) {
      this.preview.circle(x0, y0, b.radius).fill({ color, alpha: 0.35 });
      return;
    }
    this.preview.moveTo(x0, y0);
    for (let i = 2; i < b.points.length; i += 2)
      this.preview.lineTo(b.points[i]!, b.points[i + 1]!);
    this.preview.stroke({ width: 2 * b.radius, color, alpha: 0.35, cap: 'round', join: 'round' });
  }

  private onKey = (e: KeyboardEvent): void => {
    const tool = useGame.getState().mapTool;
    if (tool === 'pan') return;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable]')) return;
    if (tool === 'ruler' || isDrawTool(tool)) {
      if (e.key === 'Escape') useGame.getState().setMapTool('pan');
      return;
    }
    if (e.key === 'Enter' && !this.brush) this.finishShape();
    else if (e.key === 'Escape') {
      if (this.shape) this.cancelShape();
      else useGame.getState().setMapTool('pan');
    }
  };

  /* --- Touch: zwei Finger = zoomen + verschieben --- */

  private localPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onTouchDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    this.touches.set(e.pointerId, this.localPoint(e));
    if (this.touches.size !== 2) return;
    const [a, b] = [...this.touches.values()] as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    const mid = midpoint(a, b);
    const scale = this.world.scale.x;
    this.pinch = {
      dist: distance(a, b),
      scale,
      anchor: { x: (mid.x - this.world.x) / scale, y: (mid.y - this.world.y) / scale },
    };
    this.brush = null; // Zwei Finger = zoomen, kein Pinseltupfer
    this.onUp(); // laufendes Ziehen sauber beenden
  };

  private onTouchMove = (e: PointerEvent): void => {
    if (!this.touches.has(e.pointerId)) return;
    this.touches.set(e.pointerId, this.localPoint(e));
    if (!this.pinch || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()] as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    const r = pinchTransform(this.pinch, midpoint(a, b), distance(a, b));
    this.world.scale.set(r.scale);
    this.world.position.set(r.x, r.y);
  };

  private onTouchEnd = (e: PointerEvent): void => {
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = null;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.app.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const old = this.world.scale.x;
    const next = clampScale(old * Math.exp(-e.deltaY * 0.0015));
    const wx = (mx - this.world.x) / old;
    const wy = (my - this.world.y) / old;
    this.world.scale.set(next);
    this.world.position.set(mx - wx * next, my - wy * next);
  };

  /** Seitenkoordinaten eines Kartenpunkts (für Tests). */
  worldToPage(x: number, y: number): { x: number; y: number } {
    const p = this.world.toGlobal({ x, y });
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  }

  center(): { x: number; y: number } {
    const { width, height } = this.app.screen;
    return this.world.toLocal({ x: width / 2, y: height / 2 });
  }

  /** Dezente Daueranimation (Funken in Schablonen): reicht mit niedriger Bildrate. */
  get ambient(): boolean {
    return (
      this.draw.layer.animated ||
      this.lighting.animated ||
      this.weather.animated ||
      [...this.tokens.values()].some((v) => v.pulsing)
    );
  }

  /** Läuft eine Animation, die jedes Bild neu gezeichnet werden muss? */
  get animating(): boolean {
    return this.pings.busy || this.tokenFx;
  }

  destroy(): void {
    this.destroyed = true;
    this.app.ticker.remove(this.tickTokens);
    this.app.canvas.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('keydown', this.onKey);
    this.fog.destroy();
    this.lighting.destroy();
    this.weather.destroy();
    const c = this.app.canvas;
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('pointerdown', this.onTouchDown);
    c.removeEventListener('pointermove', this.onTouchMove);
    c.removeEventListener('pointerup', this.onTouchEnd);
    c.removeEventListener('pointercancel', this.onTouchEnd);
    this.measureLayer.destroy();
    this.draw.destroy();
    this.pings.destroy();
    for (const r of this.remoteRulers.values()) r.destroy();
    for (const v of this.tokens.values()) v.destroy();
    this.tokens.clear();
  }
}

let current: MapRenderer | null = null;

/** Mitte des sichtbaren Kartenausschnitts in Kartenkoordinaten. */
export function mapCenter(): { x: number; y: number } | null {
  return current?.center() ?? null;
}

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
}

/** Bedienhinweis unten links, passend zum Werkzeug. */
function hintFor(tool: MapTool): string {
  if (tool === 'ruler') return t('rulerHint');
  if (tool === 'draw-erase') return t('eraseHint');
  if (tool === 'draw-text') return t('drawTextHint');
  if (isDrawTool(tool)) return t('drawHint');
  if (tool === 'fog-reveal-rect' || tool === 'fog-hide-rect') return t('fogHintRect');
  if (isBrushTool(tool)) return t('fogHintBrush');
  if (isFogTool(tool)) return t('fogHintPoly');
  return isCoarsePointer() ? t('mapHintTouch') : `${t('mapHint')} · ${t('pingHint')}`;
}

export function MapView() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current!;
    let cancelled = false;
    let renderer: MapRenderer | null = null;
    let unsub: (() => void) | null = null;
    let loop: ReturnType<typeof renderOnDemand> | null = null;
    const app = new Application();
    void app
      .init({
        resizeTo: host,
        background: '#120f0b',
        antialias: true,
        autoDensity: true,
        resolution: Math.min(2, window.devicePixelRatio || 1),
      })
      .then(() => {
        if (cancelled) {
          app.destroy(true);
          return;
        }
        host.appendChild(app.canvas);
        renderer = new MapRenderer(app);
        current = renderer;
        (window as unknown as { __vttMap: MapRenderer }).__vttMap = renderer;
        const r = renderer;
        loop = renderOnDemand(
          app,
          host,
          () => r.animating,
          () => r.ambient,
        );
        renderer.render(useGame.getState());
        unsub = useGame.subscribe((s) => {
          loop?.wake();
          renderer?.render(s);
        });
      });
    return () => {
      cancelled = true;
      unsub?.();
      loop?.destroy();
      if (renderer) {
        renderer.destroy();
        if (current === renderer) current = null;
        app.destroy(true, { children: true });
      }
    };
  }, []);

  const scene = useGame((s) => {
    const id = shownSceneId(s);
    return id ? s.scenes[id] : undefined;
  });
  const isGm = useGame((s) => s.me?.role === 'gm');
  const tool = useGame((s) => s.mapTool);
  const hint = hintFor(tool);

  return (
    <div className="map">
      <div ref={hostRef} className="map-canvas" data-testid="map" />
      {!scene && <div className="map-empty">{isGm ? t('noScene') : t('waitingForScene')}</div>}
      {scene && <MapToolbar scene={scene} isGm={isGm} />}
      <InitiativeBar />
      <MonsterTurn />
      <SelectedTokenChip />
      <Dice3DOverlay />
      <CritFlash />
      <SceneCurtain />
      <div className="map-hint">{hint}</div>
    </div>
  );
}
