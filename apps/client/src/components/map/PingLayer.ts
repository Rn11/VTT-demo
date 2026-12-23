import { Container, Graphics, Text, type Ticker } from 'pixi.js';
import { PING_MS, pingFrame } from './pingWave';

interface ActivePing {
  g: Graphics;
  label: Text | null;
  start: number;
  color: string;
  x: number;
  y: number;
}

/** Abstand Namensschild über der Mitte (Bildschirmpixel). */
const LABEL_OFFSET = 18;

/** Name des Absenders über Signal oder Zeigestock. */
export function signalLabel(name: string, color: string): Text {
  const label = new Text({
    text: name,
    style: {
      fontFamily: 'Inter Variable, sans-serif',
      fontSize: 13,
      fontWeight: '600',
      fill: color,
      stroke: { color: 0x101014, width: 4, join: 'round' },
    },
    resolution: 2,
  });
  label.anchor.set(0.5, 1);
  return label;
}

/** Kartensignal: Druckwelle, Wellenringe in Spielerfarbe und Name des Absenders. */
export class PingLayer {
  readonly root = new Container();
  private active: ActivePing[] = [];
  private reduced = false;

  constructor(private ticker: Ticker) {
    this.root.eventMode = 'none';
    ticker.add(this.tick);
  }

  /** Läuft noch ein Signal? (Zeichnen nach Bedarf) */
  get busy(): boolean {
    return this.active.length > 0;
  }

  /** „Weniger Bewegung“: Ping als stehender Ring statt Wellen. */
  setReduced(reduced: boolean): void {
    this.reduced = reduced;
  }

  add(x: number, y: number, color: string, name?: string): void {
    const g = new Graphics();
    this.root.addChild(g);
    let label: Text | null = null;
    if (name) {
      label = signalLabel(name, color);
      this.root.addChild(label);
    }
    this.active.push({ g, label, start: performance.now(), color, x, y });
  }

  private tick = (): void => {
    if (this.active.length === 0) return;
    const now = performance.now();
    const zoom = this.root.parent?.scale.x || 1;
    this.active = this.active.filter((p) => {
      const t = (now - p.start) / PING_MS;
      if (t >= 1) {
        p.g.destroy();
        p.label?.destroy();
        return false;
      }
      this.drawPing(p, t, zoom);
      return true;
    });
  };

  private drawPing(p: ActivePing, t: number, zoom: number): void {
    const f = pingFrame(t, this.reduced);
    const g = p.g.clear();
    if (f.shock.alpha > 0)
      g.circle(p.x, p.y, f.shock.r / zoom).fill({ color: p.color, alpha: f.shock.alpha });
    for (const r of f.rings) {
      g.circle(p.x, p.y, r.r / zoom).stroke({
        width: 4 / zoom,
        color: p.color,
        alpha: r.alpha,
      });
      // Heller Innenrand: Welle wirkt wie Licht statt Strich.
      g.circle(p.x, p.y, r.r / zoom).stroke({
        width: 1 / zoom,
        color: 0xffffff,
        alpha: r.alpha * 0.5,
      });
    }
    g.circle(p.x, p.y, (f.dot.r * 2.2) / zoom).fill({ color: p.color, alpha: f.dot.alpha * 0.25 });
    g.circle(p.x, p.y, f.dot.r / zoom).fill({ color: p.color, alpha: f.dot.alpha });
    if (p.label) {
      p.label.alpha = f.label;
      p.label.scale.set(1 / zoom);
      p.label.position.set(p.x, p.y - LABEL_OFFSET / zoom);
    }
  }

  destroy(): void {
    this.ticker.remove(this.tick);
    this.root.destroy({ children: true });
  }
}
