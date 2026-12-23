import { Container, Graphics, type Text } from 'pixi.js';
import { signalLabel } from './PingLayer';

/** Ohne neue Meldung verschwindet ein Zeiger (Verbindung weg, Szene gewechselt). */
const EXPIRE_MS = 3000;
const FADE_MS = 250;
/** So lange bleibt der Schweif hinter dem Zeiger stehen. */
const TRAIL_MS = 350;
/** Zeitmaß, mit dem der Punkt der gemeldeten Stelle nachzieht. */
const FOLLOW_MS = 50;
/** Näher (Bildschirmpixel) gilt als angekommen. */
const ARRIVED_PX = 0.5;
const DOT_PX = 6;
const GLOW_PX = 15;
const TRAIL_WIDTH_PX = 5;
const LABEL_OFFSET_PX = 20;

interface Point {
  x: number;
  y: number;
}

export interface PointerInput {
  from: string;
  at: Point;
  /** Zuletzt gemeldet (`Date.now()`). */
  seen: number;
  color: string;
  name: string | undefined;
}

interface PointerView {
  input: PointerInput;
  root: Container;
  g: Graphics;
  label: Text | null;
  pos: Point;
  trail: (Point & { t: number })[];
  /** Beginn des Ausblendens. */
  goneAt: number | null;
}

/** Zeigestöcke aller Teilnehmer: Punkt in Spielerfarbe mit kurzem Schweif und Namen. */
export class PointerLayer {
  readonly root = new Container();
  private views = new Map<string, PointerView>();

  constructor() {
    this.root.eventMode = 'none';
  }

  sync(inputs: readonly PointerInput[]): void {
    const fresh = inputs.filter((p) => Date.now() - p.seen < EXPIRE_MS);
    for (const input of fresh) {
      const old = this.views.get(input.from);
      const same =
        old &&
        old.goneAt === null &&
        old.input.name === input.name &&
        old.input.color === input.color;
      if (same) old.input = input;
      else {
        this.drop(input.from);
        this.views.set(input.from, this.create(input));
      }
    }
    const shown = new Set(fresh.map((p) => p.from));
    for (const [from, v] of this.views) if (!shown.has(from)) v.goneAt ??= performance.now();
  }

  /** Nächstes Bild; true, solange sich etwas bewegt. */
  tick(now: number, dtMs: number, zoom: number, reduced: boolean): boolean {
    let busy = false;
    for (const [from, v] of this.views) {
      if (Date.now() - v.input.seen > EXPIRE_MS) v.goneAt ??= now;
      const fade = v.goneAt === null ? 1 : 1 - (now - v.goneAt) / FADE_MS;
      if (fade <= 0) {
        this.drop(from);
        busy = true;
        continue;
      }
      const moving = this.follow(v, now, dtMs, zoom, reduced);
      v.root.alpha = fade;
      this.draw(v, now, zoom);
      busy = busy || moving || fade < 1;
    }
    return busy;
  }

  destroy(): void {
    this.views.clear();
    this.root.destroy({ children: true });
  }

  private create(input: PointerInput): PointerView {
    const root = new Container();
    const g = new Graphics();
    const label = input.name ? signalLabel(input.name, input.color) : null;
    root.addChild(g);
    if (label) root.addChild(label);
    this.root.addChild(root);
    return { input, root, g, label, pos: input.at, trail: [], goneAt: null };
  }

  private drop(from: string): void {
    this.views.get(from)?.root.destroy({ children: true });
    this.views.delete(from);
  }

  private follow(
    v: PointerView,
    now: number,
    dtMs: number,
    zoom: number,
    reduced: boolean,
  ): boolean {
    const { at } = v.input;
    const away = Math.hypot(at.x - v.pos.x, at.y - v.pos.y) * zoom;
    if (reduced) {
      v.pos = at;
      v.trail = [];
      return away > 0;
    }
    if (away > 0) {
      const k = away < ARRIVED_PX ? 1 : 1 - Math.exp(-dtMs / FOLLOW_MS);
      v.trail.push({ ...v.pos, t: now });
      v.pos = { x: v.pos.x + (at.x - v.pos.x) * k, y: v.pos.y + (at.y - v.pos.y) * k };
    }
    const before = v.trail.length;
    v.trail = v.trail.filter((p) => now - p.t < TRAIL_MS);
    return away > 0 || before > 0;
  }

  private draw(v: PointerView, now: number, zoom: number): void {
    const { color } = v.input;
    const { x, y } = v.pos;
    const g = v.g.clear();
    v.trail.forEach((p, i) => {
      const next = v.trail[i + 1] ?? v.pos;
      const life = 1 - (now - p.t) / TRAIL_MS;
      g.moveTo(p.x, p.y)
        .lineTo(next.x, next.y)
        .stroke({ width: (TRAIL_WIDTH_PX * life) / zoom, color, alpha: life * 0.6, cap: 'round' });
    });
    g.circle(x, y, GLOW_PX / zoom).fill({ color, alpha: 0.25 });
    g.circle(x, y, DOT_PX / zoom)
      .fill({ color })
      .stroke({ width: 1.5 / zoom, color: 0xffffff, alpha: 0.9 });
    if (!v.label) return;
    v.label.scale.set(1 / zoom);
    v.label.position.set(x, y - LABEL_OFFSET_PX / zoom);
  }
}
