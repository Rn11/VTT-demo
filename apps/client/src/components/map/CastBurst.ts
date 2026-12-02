import { Graphics } from 'pixi.js';
import { easeOut } from '../../lib/easing';
import { seededRandom, templateSize } from './templates';

/** Dauer des Wirk-Effekts (ms). */
export const CAST_MS = 900;
/** Funken je Wirkung. */
const SHARDS = 26;

interface Shard {
  angle: number;
  reach: number;
  size: number;
}

/**
 * Einmaliger Effekt beim Wirken einer Schablone: Blitz am Ursprung, Druckwelle bis zum Rand
 * und nach außen fliegende Funken. Zeitbasiert, danach entsorgt.
 */
export class CastBurst {
  readonly g = new Graphics();
  private shards: Shard[];
  private readonly ox: number;
  private readonly oy: number;
  private readonly size: number;
  private readonly isCone: boolean;
  /** Kegelrichtung und halbe Öffnung (nur Kegel). */
  private readonly dir: number;
  private readonly spread: number;

  constructor(
    kind: 'cone' | 'burst',
    points: readonly number[],
    private readonly color: string,
    seed: string,
    private readonly start: number,
  ) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = points;
    this.ox = x0;
    this.oy = y0;
    this.size = Math.max(10, templateSize(points));
    this.isCone = kind === 'cone';
    this.dir = Math.atan2(y1 - y0, x1 - x0);
    this.spread = kind === 'cone' ? Math.PI / 6 : Math.PI;
    const rnd = seededRandom(`${seed}:cast`);
    this.shards = Array.from({ length: SHARDS }, () => ({
      angle: this.dir + (rnd() * 2 - 1) * this.spread,
      reach: 0.55 + rnd() * 0.5,
      size: 1.5 + rnd() * 2.5,
    }));
    this.g.eventMode = 'none';
  }

  /** Zeichnet den Stand zum Zeitpunkt `now`; false, wenn der Effekt vorbei ist. */
  draw(now: number): boolean {
    const t = (now - this.start) / CAST_MS;
    const g = this.g.clear();
    if (t >= 1) return false;
    if (t < 0) return true;
    const e = easeOut(t);
    const fade = 1 - t;
    // Blitz am Ursprung.
    const flash = Math.max(0, 1 - t * 4);
    if (flash > 0)
      g.circle(this.ox, this.oy, this.size * 0.18 * (1 + t * 3)).fill({
        color: 0xffffff,
        alpha: 0.85 * flash,
      });
    // Druckwelle: Kreis bzw. Kegelbogen, der bis zum Rand läuft.
    const r = this.size * e;
    const width = Math.max(2, this.size * 0.06 * fade);
    if (this.isCone) {
      g.moveTo(this.ox, this.oy)
        .arc(this.ox, this.oy, r, this.dir - this.spread, this.dir + this.spread)
        .closePath()
        .fill({ color: this.color, alpha: 0.28 * fade });
      g.arc(this.ox, this.oy, r, this.dir - this.spread, this.dir + this.spread).stroke({
        width,
        color: 0xffffff,
        alpha: 0.7 * fade,
      });
    } else {
      g.circle(this.ox, this.oy, r).fill({ color: this.color, alpha: 0.22 * fade });
      g.circle(this.ox, this.oy, r).stroke({ width, color: 0xffffff, alpha: 0.7 * fade });
    }
    // Funken fliegen nach außen und verglühen.
    for (const s of this.shards) {
      const d = this.size * s.reach * e;
      const x = this.ox + Math.cos(s.angle) * d;
      const y = this.oy + Math.sin(s.angle) * d;
      g.circle(x, y, s.size * 2.2).fill({ color: this.color, alpha: 0.35 * fade });
      g.circle(x, y, s.size).fill({ color: 0xffffff, alpha: 0.9 * fade });
    }
    return true;
  }
}
