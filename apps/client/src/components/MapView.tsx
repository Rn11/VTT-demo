// Pixi ohne eval: nötig, weil die Content-Security-Policy kein 'unsafe-eval' erlaubt.
import 'pixi.js/unsafe-eval';
import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import { fogKey, hexCenter, hexRadius, type Scene, type Token } from '@vtt/shared';
import { assetUrl } from '../lib/api';
import { clampScale, distance, midpoint, pinchTransform, type PinchStart } from '../lib/pinch';
import { send } from '../lib/socket';
import { shownSceneId, useGame, type GameState, type MapTool } from '../lib/store';
import { t } from '../i18n';
import { FogLayer } from './map/FogLayer';
import { MapToolbar } from './map/MapToolbar';
import { MeasureLayer } from './map/MeasureLayer';
import { renderOnDemand } from './map/renderLoop';
import { DrawController, isDrawTool } from './map/DrawController';
import { PingLayer } from './map/PingLayer';
import { CONDITION_ICONS } from './map/conditions';
import { InitiativeBar } from './CombatPanel';
import { Dice3DOverlay } from './Dice3D';

/** Mindestabstand (Kartenpixel) zwischen zwei Polygonecken bzw. Mindestgröße eines Rechtecks. */
const MIN_SHAPE_STEP = 4;

const fogOp = (tool: MapTool) => (tool.startsWith('fog-reveal') ? 'reveal' : 'hide');
const isFogTool = (tool: MapTool) => tool.startsWith('fog-');
/** Mindestabstand zwischen zwei gesendeten Lineal-Updates (ms). */
const RULER_SEND_MS = 80;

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

/* ---------- Texturen ---------- */

/**
 * Kartenbild-URL. Spieler bekommen bei Nebel ein serverseitig vernebeltes Bild;
 * `?f=` wechselt mit dem Nebelstand, damit der Browser es neu lädt.
 */
function mapUrl(s: GameState, scene: Scene): string | null {
  if (!scene.mapAssetId) return null;
  const base = assetUrl(scene.mapAssetId);
  return s.me?.role === 'player' && scene.fog.enabled ? `${base}?f=${fogKey(scene.fog)}` : base;
}
const baseUrl = (url: string) => url.split('?')[0];

function dropTexture(url: string): void {
  const p = textures.get(url);
  textures.delete(url);
  void p?.then((tex) => tex.destroy(true));
}

const textures = new Map<string, Promise<Texture>>();
function loadTexture(url: string): Promise<Texture> {
  let p = textures.get(url);
  if (!p) {
    p = (async () => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return Texture.from(img);
    })();
    p.catch(() => textures.delete(url));
    textures.set(url, p);
  }
  return p;
}

/* ---------- Figuren ---------- */

class TokenView {
  root = new Container();
  private body = new Graphics();
  private ring = new Graphics();
  private mask = new Graphics();
  private sprite: Sprite | null = null;
  private label: Text;
  private assetId: string | null = null;
  /** Lebenspunkte-Balken. */
  private hpBar = new Graphics();
  /** Zustände und Schloss über der Figur. */
  private badges = new Text({
    text: '',
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 14,
      fill: '#ffffff',
      stroke: { color: '#000000', width: 3 },
    },
  });

  constructor() {
    this.label = new Text({
      text: '',
      style: {
        fontFamily: 'Alegreya Sans, system-ui, sans-serif',
        fontSize: 14,
        fill: '#ffffff',
        stroke: { color: '#000000', width: 4 },
      },
    });
    this.label.anchor.set(0.5, 0);
    this.badges.anchor.set(0.5, 1);
    this.root.addChild(this.body, this.mask, this.ring, this.label, this.hpBar, this.badges);
    this.root.eventMode = 'static';
  }

  update(
    tok: Token,
    grid: number,
    selected: boolean,
    draggable: boolean,
    ownerColor: string | null,
  ): void {
    const r = (tok.size * grid) / 2;
    this.body.clear().circle(0, 0, r).fill(tok.color);
    this.mask
      .clear()
      .circle(0, 0, r * 0.94)
      .fill('#ffffff');
    this.ring
      .clear()
      .circle(0, 0, r)
      .stroke({
        width: selected ? 5 : 3,
        color: selected ? '#ebcf86' : (ownerColor ?? '#ffffff'),
        alpha: 0.95,
      });
    this.label.text = tok.name;
    this.label.position.set(0, r + 2);
    this.drawExtras(tok, r, grid);
    this.label.style.fontSize = Math.max(11, Math.min(18, grid * 0.22));
    this.root.alpha = tok.hidden ? 0.45 : 1;
    this.root.cursor = draggable ? 'grab' : 'default';
    this.root.hitArea = { contains: (x: number, y: number) => x * x + y * y <= r * r };

    if (tok.assetId !== this.assetId) {
      this.assetId = tok.assetId;
      this.sprite?.destroy();
      this.sprite = null;
      if (tok.assetId) {
        const id = tok.assetId;
        void loadTexture(assetUrl(id)).then((tex) => {
          if (this.assetId !== id || this.root.destroyed) return;
          this.sprite = new Sprite(tex);
          this.sprite.anchor.set(0.5);
          this.sprite.mask = this.mask;
          this.root.addChildAt(this.sprite, 1);
          this.fitSprite(r);
        });
      }
    }
    this.fitSprite(r);
  }

  private drawExtras(tok: Token, r: number, grid: number): void {
    const h = Math.max(4, grid * 0.08);
    const top = -r - h - 3;
    this.hpBar.clear();
    if (tok.hp !== null && tok.hpMax) {
      const share = Math.max(0, Math.min(1, tok.hp / tok.hpMax));
      const color = share > 0.5 ? '#4caf50' : share > 0.25 ? '#e0a030' : '#c0392b';
      this.hpBar
        .rect(-r, top, r * 2, h)
        .fill({ color: '#000000', alpha: 0.7 })
        .rect(-r, top, r * 2 * share, h)
        .fill(color);
    }
    const icons = tok.conditions.map((c) => CONDITION_ICONS[c]);
    if (tok.locked) icons.push('🔒');
    this.badges.text = icons.join(' ');
    this.badges.style.fontSize = Math.max(11, Math.min(20, grid * 0.24));
    this.badges.position.set(0, tok.hp !== null && tok.hpMax ? top - 1 : -r - 2);
  }

  private fitSprite(r: number): void {
    if (!this.sprite) return;
    const s = (r * 2) / Math.max(this.sprite.texture.width, this.sprite.texture.height);
    this.sprite.scale.set(s);
  }

  destroy(): void {
    this.root.destroy({ children: true });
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
  private preview = new Graphics();
  /** Begonnene Nebelform: Rechteck (Start + aktuelle Ecke) oder Polygonecken. */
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

  constructor(private app: Application) {
    this.world.addChild(
      this.mapLayer,
      this.grid,
      this.draw.layer.root,
      this.tokenLayer,
      this.fog.root,
      this.preview,
      this.measureLayer.root,
    );
    this.fog.root.eventMode = 'none';
    app.stage.addChild(this.world);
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
    if (!drawing && this.shape) this.cancelShape();
  }

  private clearScene(): void {
    this.sceneKey = '';
    this.sceneId = null;
    this.mapLayer.removeChildren().forEach((c) => c.destroy());
    this.grid.clear();
    for (const v of this.tokens.values()) v.destroy();
    this.tokens.clear();
    this.fog.reset();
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
    const seen = new Set<string>();
    for (const tok of Object.values(s.tokens)) {
      if (tok.sceneId !== scene.id) continue;
      seen.add(tok.id);
      let view = this.tokens.get(tok.id);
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
      view.update(tok, scene.gridSize, highlighted, draggable, ownerColor);
      if (this.drag?.id !== tok.id) view.root.position.set(tok.x, tok.y);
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
    view.root.cursor = 'grabbing';
    this.tokenLayer.addChild(view.root); // nach oben holen
  }

  private onBackgroundDown(e: FederatedPointerEvent): void {
    const tool = useGame.getState().mapTool;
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
    } else if (this.ruler) {
      const p = this.world.toLocal(e.global);
      this.showMeasure(this.ruler.x, this.ruler.y, p.x, p.y, true);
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
    this.preview.clear();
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
    if (e.key === 'Enter') this.finishShape();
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

  /** Läuft eine Animation, die jedes Bild neu gezeichnet werden muss? */
  get animating(): boolean {
    return this.pings.busy;
  }

  destroy(): void {
    this.destroyed = true;
    this.app.canvas.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('keydown', this.onKey);
    this.fog.destroy();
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
        loop = renderOnDemand(app, host, () => r.animating);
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
      <Dice3DOverlay />
      <div className="map-hint">{hint}</div>
    </div>
  );
}
