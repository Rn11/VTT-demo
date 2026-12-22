import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { qualityParams } from '../../lib/quality';
import { SwapFade } from '../../lib/crossfade';
import { particleAt, particleCount, type Weather } from './weather';

/** Wetter etwas früher neu zeichnen als die `ambient`-Bildrate, damit kein Bild ausfällt. */
const FRAME_SLACK_MS = 5;

function mistTexture(): Texture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(220,225,235,0.55)');
  g.addColorStop(0.6, 'rgba(220,225,235,0.18)');
  g.addColorStop(1, 'rgba(220,225,235,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/** Regen, Schnee oder Nebelschwaden über dem sichtbaren Kartenausschnitt (Bildschirmkoordinaten). */
export class WeatherLayer {
  readonly root = new Container();
  private g = new Graphics();
  private mist = new Container();
  private mistTex: Texture | null = null;
  private fade = new SwapFade<Weather>('none', 'none');
  private lastDraw = 0;
  private enabled = true;
  /** Bei reduzierter Bewegung: zuletzt gezeichnetes Standbild (Wetter + Größe). */
  private stillKey = '';

  constructor() {
    this.root.eventMode = 'none';
    this.root.addChild(this.mist, this.g);
  }

  /** Läuft Wetter, für das laufend neu gezeichnet werden muss? */
  get animated(): boolean {
    return this.enabled && this.weather !== 'none';
  }

  /** Gerade gezeigtes Wetter; beim Wechsel erst noch das alte. */
  private get weather(): Weather {
    return this.fade.shown;
  }

  set(weather: Weather, enabled: boolean, now: number): void {
    this.enabled = enabled;
    const before = this.weather;
    this.fade.step(weather, now, !enabled);
    this.root.alpha = this.fade.alpha;
    this.root.visible = this.weather !== 'none';
    if (before === this.weather) return;
    this.stillKey = '';
    this.g.clear();
    this.mist.removeChildren().forEach((c) => c.destroy());
  }

  tick(now: number, width: number, height: number): void {
    if (this.weather === 'none') return;
    let t = now / 1000;
    const q = qualityParams();
    if (!this.enabled) {
      // Reduzierte Bewegung: Stimmung als Standbild, nur bei Änderung neu zeichnen.
      const key = `${this.weather}:${width}x${height}:${q.particles}`;
      if (key === this.stillKey) return;
      this.stillKey = key;
      t = 0;
    } else {
      if (now - this.lastDraw < q.ambientMs - FRAME_SLACK_MS) return;
      this.lastDraw = now;
      this.stillKey = '';
    }
    const n = particleCount(this.weather, width, height, q.particles);
    if (this.weather === 'mist') this.drawMist(n, t, width, height);
    else this.drawDrops(n, t, width, height);
  }

  private drawDrops(n: number, t: number, w: number, h: number): void {
    const g = this.g.clear();
    if (this.weather === 'rain') {
      for (let i = 0; i < n; i++) {
        const p = particleAt('rain', i, t, w, h);
        const len = 10 + p.depth * 14;
        g.moveTo(p.x, p.y).lineTo(p.x - len * 0.18, p.y + len);
      }
      g.stroke({ width: 1.4, color: 0xc4d4ea, alpha: 0.55 });
      return;
    }
    for (let i = 0; i < n; i++) {
      const p = particleAt('snow', i, t, w, h);
      g.circle(p.x, p.y, 1.2 + p.depth * 2.2).fill({
        color: 0xffffff,
        alpha: 0.45 + p.depth * 0.4,
      });
    }
  }

  private drawMist(n: number, t: number, w: number, h: number): void {
    this.mistTex ??= mistTexture();
    while (this.mist.children.length < n) {
      const s = new Sprite(this.mistTex);
      s.anchor.set(0.5);
      this.mist.addChild(s);
    }
    this.mist.children.forEach((s, i) => {
      if (!(s instanceof Sprite)) return;
      s.visible = i < n;
      const p = particleAt('mist', i, t, w, h);
      s.position.set(p.x, p.y);
      s.width = 380 + p.depth * 420;
      s.height = s.width * 0.55;
      s.alpha = 0.35 + 0.25 * Math.sin(t * 0.3 + i);
    });
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.mistTex?.destroy(true);
  }
}
