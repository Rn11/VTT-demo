import { Container, Graphics } from 'pixi.js';
import type { Circle } from '@vtt/shared';
import type { FxKind } from '../../lib/spellFx';
import { qualityParams } from '../../lib/quality';
import {
  FX_STYLES,
  SPELL_FX_MS,
  boltPath,
  glowAlpha,
  particleCount,
  particleFrame,
  ringFrame,
  scatter,
  type Particle,
  type Seed,
} from './spellFxFrame';
import { seededRandom } from './templates';

type Point = { x: number; y: number };

/** Höchstens so viele Effekte gleichzeitig (Feuerball auf eine Horde). */
const ACTIVE_MAX = 24;
/** So viele zuletzt gespielte Effekte merkt sich die Ebene (E2E-Tests). */
const RECENT_MAX = 10;

interface Effect {
  g: Graphics;
  kind: FxKind;
  color: number | string;
  start: number;
  /** Mitte in Kartenpixeln; undefined = Figur ist weg. */
  at: () => Point | undefined;
  /** Kreis bzw. Umriss um die Mitte. */
  r: number;
  poly: number[] | null;
  /** Figurenradius, an dem sich Teilchen messen. */
  unit: number;
  seeds: Seed[];
  bolts: number[][];
}

export interface FxSpot {
  circle: Circle;
  /** Figurenradius (bei Flächen: halbes Feld). */
  unit: number;
  /** Folgt einer Figur statt der festen Mitte. */
  follow?: () => Point | undefined;
}

/** Kurze Zaubereffekte auf Figuren und Flächen; zeitbasiert, danach entsorgt. */
export class SpellFxLayer {
  readonly root = new Container();
  readonly recent: FxKind[] = [];
  private active: Effect[] = [];

  constructor() {
    this.root.eventMode = 'none';
  }

  /** `start` darf in der Zukunft liegen (Würfel rollen noch). */
  play(kind: FxKind, spot: FxSpot, seed: string, start: number, color?: string): void {
    if (this.active.length >= ACTIVE_MAX) return;
    const { circle, unit, follow } = spot;
    const look = FX_STYLES[kind];
    const rnd = seededRandom(`${seed}:${kind}`);
    const n = particleCount(look.count, circle.r, unit, qualityParams().particles);
    const seeds = scatter(circle, n, rnd);
    const g = new Graphics();
    this.root.addChild(g);
    this.active.push({
      g,
      kind,
      color: color ?? look.color,
      start,
      at: follow ?? (() => circle),
      r: circle.r,
      poly: circle.poly?.map((v, i) => v - (i % 2 ? circle.y : circle.x)) ?? null,
      unit,
      seeds,
      bolts: look.mark === 'bolt' ? seeds.map((s) => boltPath(s.x, s.y, unit * 2, rnd)) : [],
    });
    this.recent.push(kind);
    if (this.recent.length > RECENT_MAX) this.recent.shift();
  }

  /** Weiterzeichnen; true, solange ein Effekt läuft oder ansteht. */
  tick(now: number): boolean {
    this.active = this.active.filter((fx) => {
      const t = (now - fx.start) / SPELL_FX_MS;
      const at = fx.at();
      if (t >= 1 || !at) {
        fx.g.destroy();
        return false;
      }
      fx.g.clear();
      if (t > 0) {
        fx.g.position.set(at.x, at.y);
        draw(fx, t);
      }
      return true;
    });
    return this.active.length > 0;
  }

  clear(): void {
    for (const fx of this.active) fx.g.destroy();
    this.active = [];
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.active = [];
  }
}

function draw(fx: Effect, t: number): void {
  const { g, color } = fx;
  const look = FX_STYLES[fx.kind];
  const glow = glowAlpha(t);
  if (fx.poly) g.poly(fx.poly, true).fill({ color, alpha: 0.28 * glow });
  else {
    g.circle(0, 0, fx.r).fill({ color, alpha: 0.22 * glow });
    // Figuren leuchten zur Mitte hin; in großen Flächen sähe die Stufe wie eine Zielscheibe aus.
    if (fx.r <= fx.unit) g.circle(0, 0, fx.r * 0.7).fill({ color, alpha: 0.18 * glow });
  }
  for (let i = 0; i < look.rings; i++) {
    const ring = ringFrame(i, look.rings, t);
    if (ring)
      g.circle(0, 0, fx.r * ring.r).stroke({
        color,
        width: Math.max(1.5, fx.unit * 0.08),
        alpha: 0.75 * ring.alpha,
      });
  }
  if (look.mark === 'bolt') {
    drawBolts(fx, glow);
    return;
  }
  for (const s of fx.seeds) {
    const p = particleFrame(s, look.motion, t, fx.unit);
    if (p) drawMark(fx, p);
  }
}

/** Blitze stehen und verglühen einmal, statt zu flackern (lichtempfindliche Augen). */
function drawBolts({ g, bolts, color, unit }: Effect, alpha: number): void {
  const width = Math.max(1.5, unit * 0.07);
  for (const b of bolts) {
    g.poly(b, false).stroke({ color, width: width * 3, alpha: 0.4 * alpha, join: 'round' });
    g.poly(b, false).stroke({ color: 0xffffff, width, alpha, join: 'round' });
  }
}

function drawMark({ g, kind, color, unit }: Effect, { x, y, alpha, grow }: Particle): void {
  const { mark, core, size } = FX_STYLES[kind];
  const s = Math.max(1, unit * size * grow);
  const line = Math.max(1, s * 0.3);
  switch (mark) {
    case 'dot':
      g.circle(x, y, s * 1.5).fill({ color, alpha: 0.45 * alpha });
      g.circle(x, y, s * 0.7).fill({ color: core, alpha: 0.9 * alpha });
      return;
    case 'bubble':
      g.circle(x, y, s).fill({ color, alpha: 0.4 * alpha });
      g.circle(x, y, s).stroke({ color: core, width: line * 0.6, alpha: 0.8 * alpha });
      return;
    case 'shard': {
      // Eissplitter zeigen von der Mitte weg.
      const d = Math.hypot(x, y) || 1;
      const [dx, dy] = [(x / d) * s, (y / d) * s];
      const side = 0.35;
      g.poly([
        x + dx,
        y + dy,
        x - dy * side,
        y + dx * side,
        x - dx,
        y - dy,
        x + dy * side,
        y - dx * side,
      ])
        .fill({ color: core, alpha: 0.85 * alpha })
        .stroke({ color, width: line * 0.5, alpha });
      return;
    }
    case 'plus':
      g.moveTo(x - s, y)
        .lineTo(x + s, y)
        .moveTo(x, y - s)
        .lineTo(x, y + s);
      g.stroke({ color, width: line * 2, alpha: 0.95 * alpha, cap: 'round' });
      return;
    case 'streak':
      g.moveTo(x, y - s * 2).lineTo(x, y);
      g.stroke({ color, width: line, alpha: 0.6 * alpha, cap: 'round' });
      g.circle(x, y, line * 0.9).fill({ color: core, alpha });
      return;
    case 'bolt':
      return;
  }
}
