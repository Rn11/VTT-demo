import { Container, Graphics } from 'pixi.js';
import {
  fromPropSpace,
  propAt,
  resizeProp,
  snapProp,
  turnProp,
  type LeverTarget,
  type PropBox,
  type Scene,
  type SceneProp,
} from '@vtt/shared';
import { leverTargetAt, targetSpot, toggleTarget } from '../../lib/levers';
import { send } from '../../lib/socket';
import { useGame, type GameState } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';
import type { PropLayer } from './PropLayer';

const COLOR = '#ebcf86';
const DARK = '#1a140d';
/** Griffe in Bildschirmpixeln: gezeichnet und (fürs Tippen größer) getroffen. */
const HANDLE_PX = 7;
const HANDLE_HIT_PX = 18;
/** Abstand des Drehgriffs von der Oberkante. */
const TURN_PX = 30;
/** Kürzere Zeigerwege (Bildschirmpixel) wählen nur aus. */
const DRAG_MIN_PX = 4;

type Mode = 'move' | 'size' | 'turn';
interface Drag {
  mode: Mode;
  prop: SceneProp;
  from: Point;
  box: PropBox;
  moved: boolean;
  /** Auswahl davor (zweiter Finger stellt sie wieder her). */
  before: string | null;
}

const boxOf = ({ x, y, w, h, angle }: PropBox): PropBox => ({ x, y, w, h, angle });
const sameBox = (a: PropBox, b: PropBox) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.angle === b.angle;
const near = (a: Point, b: Point, r: number) => Math.hypot(a.x - b.x, a.y - b.y) <= r;

const sizeHandle = (o: PropBox): Point => fromPropSpace({ x: o.w / 2, y: o.h / 2 }, o);
const turnHandle = (o: PropBox, zoom: number): Point =>
  fromPropSpace({ x: 0, y: -o.h / 2 - TURN_PX / zoom }, o);

/** Werkzeug „Objekte“ (nur SL): auswählen, ziehen, an der Ecke skalieren, am Griff drehen. */
export class PropTool {
  readonly root = new Container();
  private frame = new Graphics();
  private drag: Drag | null = null;
  /** Druck auf leere Karte: hebt erst beim Loslassen ohne Ziehen die Auswahl auf. */
  private miss: Point | null = null;
  /** Beim Verbinden angetippt: gilt erst beim Loslassen ohne Ziehen. */
  private link: { target: LeverTarget; at: Point } | null = null;
  private scene: Scene | null = null;
  private zoom = 1;

  constructor(private layer: PropLayer) {
    this.root.addChild(this.frame);
    this.root.eventMode = 'none';
  }

  sync(s: GameState | null, scene: Scene | null, zoom: number): void {
    const on = s?.mapTool === 'prop' && s.me?.role === 'gm';
    if (!on || scene?.id !== this.scene?.id) {
      this.drag = null;
      this.miss = null;
      this.link = null;
    }
    this.scene = on ? scene : null;
    // Fremde Änderung während des Ziehens: gezogene Lage weiter zeigen.
    if (this.drag) this.layer.preview(this.drag.prop.id, this.drag.box);
    this.redraw(zoom);
  }

  private selected(): SceneProp | null {
    const { propId } = useGame.getState();
    return this.scene?.props.find((p) => p.id === propId) ?? null;
  }

  /** Griffe bleiben beim Zoomen gleich groß. */
  rescale(zoom: number): void {
    if (this.scene && zoom !== this.zoom) this.redraw(zoom);
  }

  private redraw(zoom: number): void {
    this.zoom = zoom;
    this.frame.clear();
    const prop = this.selected();
    if (!prop) return;
    const box = this.drag?.box ?? prop;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => fromPropSpace({ x: (x! * box.w) / 2, y: (y! * box.h) / 2 }, box));
    const line = { width: 2 / zoom, color: COLOR };
    this.drawLinks(prop, box, zoom);
    this.frame.poly(corners).stroke(line);
    if (prop.locked) return;
    const top = fromPropSpace({ x: 0, y: -box.h / 2 }, box);
    const turn = turnHandle(box, zoom);
    const size = sizeHandle(box);
    const r = HANDLE_PX / zoom;
    const edge = { width: 1.5 / zoom, color: DARK };
    this.frame.moveTo(top.x, top.y).lineTo(turn.x, turn.y).stroke(line);
    this.frame.circle(turn.x, turn.y, r).fill(COLOR).stroke(edge);
    this.frame
      .rect(size.x - r, size.y - r, 2 * r, 2 * r)
      .fill(COLOR)
      .stroke(edge);
  }

  /** Linien vom Hebel zu allem, was er schaltet. */
  private drawLinks(prop: SceneProp, from: Point, zoom: number): void {
    for (const target of prop.lever ?? []) {
      const to = this.scene && targetSpot(this.scene, target);
      if (!to) continue;
      this.frame
        .moveTo(from.x, from.y)
        .lineTo(to.x, to.y)
        .stroke({ width: 1.5 / zoom, color: COLOR, alpha: 0.7 })
        .circle(to.x, to.y, HANDLE_PX / zoom)
        .stroke({ width: 2 / zoom, color: COLOR });
    }
  }

  /** true = Klick verbraucht; auf leerer Karte bleibt Verschieben möglich. `screen`: Stelle am Bildschirm. */
  down(p: Point, zoom: number, screen: Point): boolean {
    if (!this.scene) return false;
    // Zweiter Finger während des Ziehens: nur abbrechen, nichts Neues greifen.
    if (this.drag || this.miss || this.link) {
      this.cancel();
      return true;
    }
    const before = useGame.getState().propId;
    const chosen = this.selected();
    const reach = HANDLE_HIT_PX / zoom;
    if (chosen && useGame.getState().propLink) {
      const target = leverTargetAt(this.scene, p, reach);
      this.link = target && { target, at: { x: screen.x, y: screen.y } };
      return false;
    }
    const start = (mode: Mode, prop: SceneProp) => {
      this.drag = { mode, prop, from: p, box: boxOf(prop), moved: false, before };
      return true;
    };
    if (chosen && !chosen.locked) {
      if (near(p, turnHandle(chosen, zoom), reach)) return start('turn', chosen);
      if (near(p, sizeHandle(chosen), reach)) return start('size', chosen);
    }
    const hit = propAt(this.scene.props, p);
    if (!hit) {
      this.miss = { x: screen.x, y: screen.y };
      return false;
    }
    useGame.getState().selectProp(hit.id);
    // Gesperrte lassen sich wählen, die Karte darunter zieht mit.
    return !hit.locked && start('move', hit);
  }

  /** true = Bewegung verbraucht. */
  move(p: Point, zoom: number, screen: Point): boolean {
    const { drag: d, scene } = this;
    // Am Bildschirm messen: Beim Verschieben der Karte wandert der Kartenpunkt mit dem Zeiger.
    if (this.miss && !near(screen, this.miss, DRAG_MIN_PX)) this.miss = null;
    if (this.link && !near(screen, this.link.at, DRAG_MIN_PX)) this.link = null;
    if (!d || !scene) return false;
    if (!d.moved && near(p, d.from, DRAG_MIN_PX / zoom)) return true;
    const box = this.boxAt(d, p, scene);
    this.drag = { ...d, box, moved: true };
    this.layer.preview(d.prop.id, box);
    this.redraw(zoom);
    return true;
  }

  private boxAt({ mode, prop, from }: Drag, p: Point, scene: Scene): PropBox {
    const snap = useGame.getState().propSnap;
    const old = boxOf(prop);
    if (mode === 'turn') return { ...old, angle: turnProp(old, p, snap) };
    if (mode === 'size') return resizeProp(old, p, snap ? scene.gridSize / 2 : 0);
    const free = {
      ...old,
      x: Math.round(old.x + p.x - from.x),
      y: Math.round(old.y + p.y - from.y),
    };
    return snap ? { ...free, ...snapProp(free, scene) } : free;
  }

  up(): void {
    const { drag: d, scene, link } = this;
    this.drag = null;
    this.link = null;
    const chosen = this.selected();
    if (link && scene && chosen) toggleTarget(scene, chosen, link.target);
    if (this.miss) useGame.getState().selectProp(null);
    this.miss = null;
    if (!d?.moved || !scene || sameBox(d.box, d.prop)) return;
    const sent = send({ type: 'prop.update', sceneId: scene.id, id: d.prop.id, patch: d.box });
    if (sent) useGame.getState().placePropLocal(scene.id, d.prop.id, d.box);
    else this.layer.preview(d.prop.id, d.prop);
  }

  /** Zweiter Finger: Ziehen verwerfen. */
  cancel(): void {
    const d = this.drag;
    this.drag = null;
    this.miss = null;
    this.link = null;
    if (!d) return;
    this.layer.preview(d.prop.id, d.prop);
    useGame.getState().selectProp(d.before);
  }

  /** Entf löscht, Esc hebt die Auswahl auf; true = Taste verbraucht. */
  key(key: string): boolean {
    const prop = this.selected();
    if (!prop || !this.scene) return false;
    if (key === 'Escape' && useGame.getState().propLink) {
      useGame.getState().setPropLink(false);
      return true;
    }
    if (key === 'Escape') this.cancel();
    else if (key === 'Delete' || key === 'Backspace')
      send({ type: 'prop.remove', sceneId: this.scene.id, id: prop.id });
    else return false;
    useGame.getState().selectProp(null);
    return true;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
