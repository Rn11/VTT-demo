import { Container, Sprite, Texture } from 'pixi.js';
import { qualityParams } from '../../lib/quality';
import { SwapFade } from '../../lib/crossfade';
import { moteAt, moteCount, type SceneParticles } from './sceneParticles';

/** Etwas früher neu setzen als die `ambient`-Bildrate (Grafikqualität), damit kein Bild ausfällt. */
const FRAME_SLACK_MS = 5;
/** Kantenlänge der Punkt-Textur in Pixeln. */
const DOT_PX = 64;
/** Leuchtende Teilchen: Hof so viel größer als der Kern. */
const GLOW_SCALE = 5;
/** Matte Teilchen: nur Kern, wenig Hof. */
const MATTE_SCALE = 3;

/** Weicher Lichtpunkt: heller Kern, weicher Hof (weiß, wird eingefärbt). */
function dotTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = DOT_PX;
  const ctx = c.getContext('2d')!;
  const r = DOT_PX / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DOT_PX, DOT_PX);
  return Texture.from(c);
}

/** Glühwürmchen, Staub oder Asche über dem Kartenausschnitt (Bildschirmkoordinaten). */
export class ParticleLayer {
  readonly root = new Container();
  private tex: Texture | null = null;
  private fade = new SwapFade<SceneParticles>('none', 'none');
  private enabled = true;
  private lastDraw = 0;
  /** Bei reduzierter Bewegung: zuletzt gezeichnetes Standbild. */
  private stillKey = '';

  constructor() {
    this.root.eventMode = 'none';
  }

  /** Muss laufend neu gezeichnet werden? */
  get animated(): boolean {
    return this.enabled && this.kind !== 'none';
  }

  /** Gerade gezeigte Teilchen; beim Wechsel erst noch die alten. */
  private get kind(): SceneParticles {
    return this.fade.shown;
  }

  set(kind: SceneParticles, enabled: boolean, now: number): void {
    this.enabled = enabled;
    const before = this.kind;
    this.fade.step(kind, now, !enabled);
    this.root.alpha = this.fade.alpha;
    this.root.visible = this.kind !== 'none';
    if (before === this.kind) return;
    this.stillKey = '';
  }

  /** `ox`/`oy`: Kartenverschiebung, damit Teilchen beim Schieben mitziehen. */
  tick(now: number, width: number, height: number, ox: number, oy: number): void {
    if (this.kind === 'none') return;
    let t = now / 1000;
    if (!this.enabled) {
      const key = `${this.kind}:${width}x${height}:${qualityParams().particles}:${Math.round(ox)},${Math.round(oy)}`;
      if (key === this.stillKey) return;
      this.stillKey = key;
      t = 0;
    } else {
      if (now - this.lastDraw < qualityParams().ambientMs - FRAME_SLACK_MS) return;
      this.lastDraw = now;
      this.stillKey = '';
    }
    this.draw(t, width, height, ox, oy);
  }

  private draw(t: number, w: number, h: number, ox: number, oy: number): void {
    this.tex ??= dotTexture();
    // Weniger Teilchen bei niedrigerer Grafikqualität, aber nie ganz weg.
    const n = Math.max(1, Math.round(moteCount(this.kind, w, h) * qualityParams().particles));
    while (this.root.children.length < n) {
      const s = new Sprite(this.tex);
      s.anchor.set(0.5);
      this.root.addChild(s);
    }
    this.root.children.forEach((c, i) => {
      if (!(c instanceof Sprite)) return;
      c.visible = i < n;
      if (!c.visible) return;
      const m = moteAt(this.kind, i, t, w, h, ox, oy);
      c.position.set(m.x, m.y);
      c.tint = m.color;
      c.alpha = m.alpha;
      c.blendMode = m.glow ? 'add' : 'normal';
      c.width = c.height = m.size * (m.glow ? GLOW_SCALE : MATTE_SCALE);
    });
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.tex?.destroy(true);
  }
}
