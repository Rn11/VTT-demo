import { Container, Graphics } from 'pixi.js';
import { fromPropSpace, hasUse, type Scene, type SceneLight, type SceneProp } from '@vtt/shared';

const GOLD = '#ebcf86';
const DARK = '#1a140d';
/** Größe der Marken in Bildschirmpixeln. */
const LIGHT_PX = 10;
const PROP_PX = 5;
const OFF_ALPHA = 0.7;

/** Flamme (brennt) oder nur ihr Umriss (gelöscht). */
function flame(g: Graphics, l: SceneLight, r: number): void {
  g.circle(l.x, l.y, r)
    .fill({ color: DARK, alpha: 0.75 })
    .stroke({ width: r / 6, color: GOLD, alpha: l.on ? 1 : OFF_ALPHA });
  g.moveTo(l.x, l.y - r * 0.65)
    .quadraticCurveTo(l.x + r * 0.75, l.y + r * 0.1, l.x, l.y + r * 0.55)
    .quadraticCurveTo(l.x - r * 0.75, l.y + r * 0.1, l.x, l.y - r * 0.65);
  if (l.on) g.fill({ color: l.color });
  else g.stroke({ width: r / 7, color: GOLD, alpha: OFF_ALPHA });
}

/** Punkt in der unteren rechten Ecke: Hier lässt sich klicken. */
function dot(g: Graphics, p: SceneProp, r: number): void {
  const inset = (half: number) => Math.max(0, half - r * 1.6);
  const { x, y } = fromPropSpace({ x: inset(p.w / 2), y: inset(p.h / 2) }, p);
  g.circle(x, y, r)
    .fill({ color: GOLD, alpha: p.visible ? 0.95 : 0.5 })
    .stroke({ width: r / 3, color: DARK });
}

/** Dezente Marken an allem, was dieser Browser anklicken kann (Hebel, Truhen, freigegebene Lichter). */
export class UseLayer {
  readonly root = new Container();
  private marks = new Graphics();
  private scene: Scene | null = null;
  private isGm = false;
  private zoom = 1;

  constructor() {
    this.root.addChild(this.marks);
    this.root.eventMode = 'none';
  }

  sync(scene: Scene | null, isGm: boolean, zoom: number): void {
    const same = scene?.props === this.scene?.props && scene?.lights === this.scene?.lights;
    const changed = !same || isGm !== this.isGm || zoom !== this.zoom;
    this.scene = scene;
    this.isGm = isGm;
    if (changed) this.redraw(zoom);
  }

  /** Marken bleiben beim Zoomen gleich groß. */
  rescale(zoom: number): void {
    if (zoom !== this.zoom) this.redraw(zoom);
  }

  private redraw(zoom: number): void {
    this.zoom = zoom;
    const g = this.marks.clear();
    if (!this.scene) return;
    for (const p of this.scene.props)
      if (this.isGm ? hasUse(p) : p.usable) dot(g, p, PROP_PX / zoom);
    for (const l of this.scene.lights) if (l.usable) flame(g, l, LIGHT_PX / zoom);
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
