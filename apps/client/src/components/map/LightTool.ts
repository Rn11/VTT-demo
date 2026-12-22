import { Container, Graphics } from 'pixi.js';
import { lightNear, type Scene, type SceneLight } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame, type GameState } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';

const RING = '#ebcf86';
const DARK = '#1a140d';
/** Marken in Bildschirmpixeln: gezeichnet und (fürs Tippen größer) getroffen. */
const MARK_PX = 9;
const MARK_HIT_PX = 20;
/** Kürzere Zeigerwege (Bildschirmpixel) zählen als Klick. */
const DRAG_MIN_PX = 4;
const OFF_ALPHA = 0.45;

interface Drag {
  light: SceneLight;
  from: Point;
  at: Point;
  moved: boolean;
  /** Auswahl davor (zweiter Finger stellt sie wieder her). */
  before: string | null;
}

const near = (a: Point, b: Point, r: number) => Math.hypot(a.x - b.x, a.y - b.y) <= r;

/** Werkzeug „Lichter“ (nur SL): Klick setzt oder wählt ein festes Licht, Ziehen verschiebt es. */
export class LightTool {
  readonly root = new Container();
  private marks = new Graphics();
  private drag: Drag | null = null;
  /** Druck auf leere Karte: setzt oder hebt die Auswahl auf, aber erst beim Loslassen. */
  private miss: { at: Point; screen: Point } | null = null;
  private scene: Scene | null = null;
  private zoom = 1;

  constructor() {
    this.root.addChild(this.marks);
    this.root.eventMode = 'none';
  }

  sync(s: GameState | null, scene: Scene | null, zoom: number): void {
    const on = s?.mapTool === 'light' && s.me?.role === 'gm';
    if (!on || scene?.id !== this.scene?.id) this.drag = this.miss = null;
    this.scene = on ? scene : null;
    this.redraw(zoom);
  }

  /** Marken bleiben beim Zoomen gleich groß. */
  rescale(zoom: number): void {
    if (this.scene && zoom !== this.zoom) this.redraw(zoom);
  }

  /** Wo ein Licht gerade leuchtet (beim Ziehen am Zeiger). */
  placeOf(l: SceneLight): Point {
    return this.drag?.moved && this.drag.light.id === l.id ? this.drag.at : l;
  }

  private redraw(zoom: number): void {
    this.zoom = zoom;
    const g = this.marks.clear();
    if (!this.scene) return;
    const { lightId } = useGame.getState();
    const r = MARK_PX / zoom;
    for (const l of this.scene.lights) {
      const { x, y } = this.placeOf(l);
      const alpha = l.on ? 1 : OFF_ALPHA;
      if (l.id === lightId) {
        // Helles und dämmriges Licht.
        const reach = l.radius * this.scene.gridSize;
        g.circle(x, y, reach).stroke({ width: 2 / zoom, color: RING });
        g.circle(x, y, 2 * reach).stroke({ width: 1 / zoom, color: RING, alpha: 0.6 });
        g.circle(x, y, r * 1.6).stroke({ width: 2 / zoom, color: RING });
      }
      g.circle(x, y, r)
        .fill({ color: l.on ? l.color : DARK, alpha })
        .stroke({ width: 2 / zoom, color: l.on ? DARK : l.color });
    }
  }

  /** true = Klick verbraucht; auf leerer Karte bleibt Verschieben möglich. */
  down(p: Point, zoom: number, screen: Point): boolean {
    if (!this.scene) return false;
    // Zweiter Finger: nur abbrechen, nichts Neues greifen.
    if (this.drag || this.miss) {
      this.cancel();
      return true;
    }
    const hit = lightNear(this.scene.lights, p, MARK_HIT_PX / zoom);
    if (!hit) {
      this.miss = { at: p, screen: { x: screen.x, y: screen.y } };
      return false;
    }
    const { lightId, selectLight } = useGame.getState();
    this.drag = { light: hit, from: p, at: { x: hit.x, y: hit.y }, moved: false, before: lightId };
    selectLight(hit);
    return true;
  }

  /** true = Bewegung verbraucht. */
  move(p: Point, zoom: number, screen: Point): boolean {
    const d = this.drag;
    // Am Bildschirm messen: Beim Verschieben der Karte wandert der Kartenpunkt mit dem Zeiger.
    if (this.miss && !near(screen, this.miss.screen, DRAG_MIN_PX)) this.miss = null;
    if (!d) return false;
    if (!d.moved && near(p, d.from, DRAG_MIN_PX / zoom)) return true;
    const at = {
      x: Math.round(d.light.x + p.x - d.from.x),
      y: Math.round(d.light.y + p.y - d.from.y),
    };
    this.drag = { ...d, at, moved: true };
    this.redraw(zoom);
    return true;
  }

  up(): void {
    const { drag: d, miss, scene } = this;
    this.drag = this.miss = null;
    if (!scene) return;
    const { lightId, lightLook, selectLight, moveLightLocal } = useGame.getState();
    if (miss && lightId) selectLight(null);
    else if (miss) {
      const [x, y] = [Math.round(miss.at.x), Math.round(miss.at.y)];
      send({ type: 'light.add', sceneId: scene.id, x, y, look: lightLook });
    } else if (d?.moved) {
      if (send({ type: 'light.update', sceneId: scene.id, id: d.light.id, patch: d.at }))
        moveLightLocal(scene.id, d.light.id, d.at);
      else this.redraw(this.zoom);
    }
  }

  /** Zweiter Finger: Ziehen verwerfen. */
  cancel(): void {
    const d = this.drag;
    this.drag = this.miss = null;
    if (!d) return;
    const before = this.scene?.lights.find((l) => l.id === d.before) ?? null;
    useGame.getState().selectLight(before);
    this.redraw(this.zoom);
  }

  /** Entf löscht, Esc hebt die Auswahl auf; true = Taste verbraucht. */
  key(key: string): boolean {
    const { lightId, selectLight } = useGame.getState();
    if (!lightId || !this.scene) return false;
    if (key === 'Escape') this.cancel();
    else if (key === 'Delete' || key === 'Backspace')
      send({ type: 'light.remove', sceneId: this.scene.id, id: lightId });
    else return false;
    selectLight(null);
    return true;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
