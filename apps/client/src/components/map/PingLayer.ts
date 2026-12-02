import { Container, Graphics, type Ticker } from 'pixi.js';

/** Dauer eines Pings in Millisekunden. */
const PING_MS = 1600;
const RINGS = 3;

/** Kurzes, pulsierendes Kartensignal. */
export class PingLayer {
  readonly root = new Container();
  private active: { g: Graphics; start: number; color: string; x: number; y: number }[] = [];

  constructor(private ticker: Ticker) {
    this.root.eventMode = 'none';
    ticker.add(this.tick);
  }

  /** Läuft noch ein Signal? (Zeichnen nach Bedarf) */
  get busy(): boolean {
    return this.active.length > 0;
  }

  add(x: number, y: number, color: string): void {
    const g = new Graphics();
    this.root.addChild(g);
    this.active.push({ g, start: performance.now(), color, x, y });
  }

  private tick = (): void => {
    if (this.active.length === 0) return;
    const now = performance.now();
    const zoom = this.root.parent?.scale.x || 1;
    this.active = this.active.filter((p) => {
      const t = (now - p.start) / PING_MS;
      if (t >= 1) {
        p.g.destroy();
        return false;
      }
      p.g.clear();
      for (let i = 0; i < RINGS; i++) {
        const k = (t + i / RINGS) % 1;
        p.g
          .circle(p.x, p.y, (8 + k * 60) / zoom)
          .stroke({ width: 3 / zoom, color: p.color, alpha: (1 - k) * (1 - t * 0.5) });
      }
      p.g.circle(p.x, p.y, 5 / zoom).fill({ color: p.color, alpha: 1 - t });
      return true;
    });
  };

  destroy(): void {
    this.ticker.remove(this.tick);
    this.root.destroy({ children: true });
  }
}
