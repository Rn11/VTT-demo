import { Container, Graphics } from 'pixi.js';
import { fromPropSpace, snapProp, type PropBox, type Scene, type SceneLight } from '@vtt/shared';
import {
  countThings,
  liveThings,
  movable,
  onlyThing,
  pickedAt,
  type ThingRef,
  type Things,
} from '../../lib/mapThings';
import { send } from '../../lib/socket';
import { useGame, type GameState } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';
import type { PropLayer } from './PropLayer';

const COLOR = '#ebcf86';
const DARK = '#1a140d';
/** Marken in Bildschirmpixeln: gezeichnet und (fürs Tippen größer) getroffen. */
const LIGHT_PX = 8;
export const THING_HIT_PX = 20;
/** Kürzere Zeigerwege (Bildschirmpixel) zählen als Klick. */
const DRAG_MIN_PX = 4;

type Held = Pick<Scene, 'props' | 'lights'>;
type Spot = Point & { id: string };

/**
 * Ausgewählte Objekte und Lichter der SL neben den Figuren: umranden und gemeinsam ziehen. Führt
 * eine Figur, gibt MapView den Versatz vor (`hold`, `shift`, `take`), sonst zieht `down` … `up`.
 */
export class PickTool {
  readonly root = new Container();
  private frame = new Graphics();
  private scene: Scene | null = null;
  private zoom = 1;
  /** Werkzeug „Auswählen“: Marken aller Lichter zeigen, sonst sind sie nicht zu treffen. */
  private marks = false;
  private held: Held | null = null;
  private by: Point = { x: 0, y: 0 };
  /** Ziehen ohne Figur: woran gegriffen wurde. */
  private grab: { ref: ThingRef; from: Point; box: PropBox | null; moved: boolean } | null = null;

  constructor(private layer: PropLayer) {
    this.root.addChild(this.frame);
    this.root.eventMode = 'none';
  }

  sync(s: GameState | null, scene: Scene | null, zoom: number): void {
    const picking = s?.mapTool === 'pan' || s?.mapTool === 'select';
    const on = picking && s?.me?.role === 'gm';
    if (!on || scene?.id !== this.scene?.id) this.release();
    this.scene = on ? scene : null;
    this.marks = s?.mapTool === 'select';
    // Fremde Änderung während des Ziehens: gezogene Lage weiter zeigen.
    if (this.held) this.preview();
    this.redraw(zoom);
  }

  /** Rahmen und Marken bleiben beim Zoomen gleich dick. */
  rescale(zoom: number): void {
    if (this.scene && zoom !== this.zoom) this.redraw(zoom);
  }

  /** Zieht gerade etwas ohne führende Figur? */
  get dragging(): boolean {
    return this.grab !== null;
  }

  /** Ausgewählte Objekte und Lichter dieser Szene. */
  get things(): Things {
    return liveThings(useGame.getState().picks, this.scene);
  }

  /** Wo ein Licht gerade leuchtet (beim Ziehen mit). */
  placeOf(l: SceneLight): Point {
    if (!this.held?.lights.some((x) => x.id === l.id)) return l;
    return { x: l.x + this.by.x, y: l.y + this.by.y };
  }

  hit(p: Point, zoom: number): ThingRef | null {
    return this.scene && pickedAt(this.scene, this.things, p, THING_HIT_PX / zoom);
  }

  /** Auswahl mitnehmen (Ziehen beginnt). */
  hold(): void {
    const { scene } = this;
    if (!scene || !countThings(this.things)) return;
    this.held = movable(scene, this.things);
    this.by = { x: 0, y: 0 };
  }

  /** Versatz seit dem Greifen zeigen, noch ohne Server. */
  shift(by: Point): void {
    if (!this.held) return;
    this.by = by;
    this.preview();
    this.redraw(this.zoom);
  }

  /** Losgelassen: neue Stellen (null = nichts mitgezogen). */
  take(by: Point): { props: Spot[]; lights: Spot[] } | null {
    const { held } = this;
    if (!held) return null;
    const spot = ({ id, x, y }: Spot): Spot => ({
      id,
      x: Math.round(x + by.x),
      y: Math.round(y + by.y),
    });
    const spots = { props: held.props.map(spot), lights: held.lights.map(spot) };
    this.held = null;
    return countThings({ props: held.props.map((p) => p.id), lights: held.lights.map((l) => l.id) })
      ? spots
      : null;
  }

  /** Ziehen verwerfen: alles steht wieder am alten Platz. */
  release(): void {
    const { held } = this;
    this.held = null;
    this.grab = null;
    if (!held) return;
    for (const p of held.props) this.layer.preview(p.id, p);
    this.redraw(this.zoom);
  }

  /** Ausgewähltes gegriffen, ohne dass eine Figur führt; true = Klick verbraucht. */
  down(p: Point, zoom: number): boolean {
    const ref = this.hit(p, zoom);
    if (!ref || !this.scene) return false;
    const box = ref.kind === 'props' ? this.scene.props.find((o) => o.id === ref.id) : null;
    this.grab = { ref, from: p, box: box ?? null, moved: false };
    this.hold();
    return true;
  }

  /** true = Bewegung verbraucht. */
  move(p: Point, zoom: number): boolean {
    const { grab: g, scene } = this;
    if (!g || !scene) return false;
    const by = { x: p.x - g.from.x, y: p.y - g.from.y };
    if (!g.moved && Math.hypot(by.x, by.y) * zoom < DRAG_MIN_PX) return true;
    this.grab = { ...g, moved: true };
    this.shift(this.snapped(by, scene));
    return true;
  }

  /** Das gegriffene Objekt rastet ein, der Rest behält seinen Abstand. */
  private snapped(by: Point, scene: Scene): Point {
    const box = this.grab?.box;
    if (!box || !useGame.getState().propSnap) return by;
    const at = snapProp({ ...box, x: box.x + by.x, y: box.y + by.y }, scene);
    return { x: at.x - box.x, y: at.y - box.y };
  }

  up(): void {
    const { grab: g, scene, by } = this;
    if (!g) return;
    if (!g.moved || !scene) {
      this.release();
      // Nur geklickt: aus der Gruppe dieses eine wählen.
      if (scene) useGame.getState().selectTokens([], { sceneId: scene.id, ...onlyThing(g.ref) });
      return;
    }
    this.grab = null;
    const held = this.held;
    const spots = this.take(by);
    if (!spots || (by.x === 0 && by.y === 0)) return;
    if (send({ type: 'mapGroup.move', sceneId: scene.id, tokens: [], ...spots }))
      useGame.getState().moveThingsLocal(scene.id, spots);
    else {
      this.held = held;
      this.release();
    }
  }

  private preview(): void {
    for (const p of this.held?.props ?? [])
      this.layer.preview(p.id, { ...p, x: p.x + this.by.x, y: p.y + this.by.y });
  }

  private redraw(zoom: number): void {
    this.zoom = zoom;
    const g = this.frame.clear();
    const { scene, things } = this;
    if (!scene) return;
    const line = { width: 2 / zoom, color: COLOR };
    const lifted = new Set(this.held?.props.map((p) => p.id));
    for (const p of scene.props) {
      if (!things.props.includes(p.id)) continue;
      const box = lifted.has(p.id) ? { ...p, x: p.x + this.by.x, y: p.y + this.by.y } : p;
      const [w, h] = [box.w / 2, box.h / 2];
      const corners = [
        { x: -w, y: -h },
        { x: w, y: -h },
        { x: w, y: h },
        { x: -w, y: h },
      ].map((c) => fromPropSpace(c, box));
      g.poly(corners).stroke(line);
    }
    const r = LIGHT_PX / zoom;
    for (const l of scene.lights) {
      const picked = things.lights.includes(l.id);
      if (!picked && !this.marks) continue;
      const { x, y } = this.placeOf(l);
      g.circle(x, y, r)
        .fill({ color: l.on ? l.color : DARK, alpha: picked ? 1 : 0.7 })
        .stroke({ width: 1.5 / zoom, color: l.on ? DARK : l.color });
      if (picked) g.circle(x, y, r * 1.7).stroke(line);
    }
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
