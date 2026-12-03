import { Graphics } from 'pixi.js';
import type { Condition } from '@vtt/shared';
import { qualityParams } from '../../lib/quality';

/**
 * Animierte Auren für Zustände: farbiger Schein unter der Figur, kleine Teilchen darüber.
 * Alles aus der Zeit berechnet (kein Zustand je Teilchen), daher billig und ohne Drift.
 */

type Motion = 'rise' | 'fall' | 'orbit' | 'crown' | 'spin' | 'wisp';

interface AuraStyle {
  color: number;
  /** Teilchenbewegung; null = nur Schein. */
  motion: Motion | null;
  /** Teilchen je Figur. */
  count: number;
  /** Dauer eines Teilchenzyklus (ms). */
  period: number;
  /** Teilchengröße relativ zum Figurenradius. */
  size: number;
  shape: 'dot' | 'spark' | 'heart' | 'star' | 'drop' | 'dash';
}

/** Welche Zustände eine Aura bekommen (die übrigen zeigen nur ihr Symbol). */
export const AURAS: Partial<Record<Condition, AuraStyle>> = {
  poisoned: { color: 0x6bdc4a, motion: 'rise', count: 7, period: 2200, size: 0.07, shape: 'dot' },
  burning: { color: 0xff8a2a, motion: 'rise', count: 10, period: 1300, size: 0.06, shape: 'spark' },
  blessed: { color: 0xffe08a, motion: 'orbit', count: 6, period: 4200, size: 0.07, shape: 'star' },
  stunned: { color: 0xffe14d, motion: 'crown', count: 3, period: 1800, size: 0.09, shape: 'star' },
  charmed: { color: 0xff7ab8, motion: 'rise', count: 4, period: 2600, size: 0.09, shape: 'heart' },
  frightened: { color: 0x9b6ad8, motion: 'wisp', count: 5, period: 3000, size: 0.12, shape: 'dot' },
  bleeding: { color: 0xd8262c, motion: 'fall', count: 4, period: 1600, size: 0.06, shape: 'drop' },
  concentrating: {
    color: 0x6ab8ff,
    motion: 'spin',
    count: 8,
    period: 6000,
    size: 0.05,
    shape: 'dash',
  },
};

/** Zustände mit Aura in fester Reihenfolge (stabile Darstellung). */
export function auraConditions(conditions: readonly Condition[]): Condition[] {
  return (Object.keys(AURAS) as Condition[]).filter((c) => conditions.includes(c));
}

/** Position und Deckkraft eines Teilchens (Figurenmitte = 0/0) zum Zeitpunkt `phase` ∈ [0, 1). */
export function particleAt(
  motion: Motion,
  i: number,
  count: number,
  phase: number,
  r: number,
): { x: number; y: number; alpha: number } {
  const p = (phase + i / count) % 1;
  // Pseudozufällige, aber feste Streuung je Teilchen.
  const jitter = Math.sin(i * 12.9898) * 0.5 + 0.5;
  const fade = Math.sin(p * Math.PI);
  switch (motion) {
    case 'rise':
      return {
        x: (jitter * 2 - 1) * r * 0.85 + Math.sin(p * Math.PI * 2 + i) * r * 0.08,
        y: r * 0.6 - p * r * 1.9,
        alpha: fade,
      };
    case 'fall':
      return { x: (jitter * 2 - 1) * r * 0.6, y: r * 0.2 + p * p * r * 1.2, alpha: fade };
    case 'orbit': {
      const a = (i / count + phase) * Math.PI * 2;
      return {
        x: Math.cos(a) * r * 1.2,
        y: Math.sin(a) * r * 0.45 - r * 0.1,
        alpha: 0.55 + 0.45 * Math.sin(a),
      };
    }
    case 'crown': {
      const a = (i / count + phase) * Math.PI * 2;
      return { x: Math.cos(a) * r * 0.55, y: -r * 1.05 + Math.sin(a) * r * 0.18, alpha: 1 };
    }
    case 'spin': {
      const a = (i / count + phase) * Math.PI * 2;
      return { x: Math.cos(a) * r * 1.18, y: Math.sin(a) * r * 1.18, alpha: 0.85 };
    }
    case 'wisp': {
      const a = (i / count) * Math.PI * 2 + phase * 1.5;
      const d = r * (0.95 + 0.25 * Math.sin(p * Math.PI * 2));
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, alpha: 0.35 * fade };
    }
  }
}

function drawShape(g: Graphics, shape: AuraStyle['shape'], x: number, y: number, s: number): void {
  switch (shape) {
    case 'dot':
      g.circle(x, y, s);
      return;
    case 'spark':
      g.circle(x, y, s * 0.8);
      return;
    case 'drop':
      g.moveTo(x, y - s * 1.6)
        .quadraticCurveTo(x + s, y, x, y + s)
        .quadraticCurveTo(x - s, y, x, y - s * 1.6);
      return;
    case 'heart':
      g.moveTo(x, y + s)
        .bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.4, x, y - s * 0.4)
        .bezierCurveTo(x + s * 0.6, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s);
      return;
    case 'star':
      g.star(x, y, 4, s * 1.3, s * 0.45);
      return;
    case 'dash':
      g.circle(x, y, s * 0.7);
      return;
  }
}

export class ConditionAura {
  /** Schein unter der Figur. */
  readonly back = new Graphics();
  /** Teilchen über der Figur. */
  readonly front = new Graphics();
  private active: Condition[] = [];
  private radius = 0;
  private motion = true;
  private lastDraw = -Infinity;

  constructor() {
    this.back.eventMode = 'none';
    this.front.eventMode = 'none';
  }

  set(conditions: readonly Condition[], r: number, motion: boolean): void {
    this.active = auraConditions(conditions);
    this.radius = r;
    this.motion = motion;
    this.back.visible = this.front.visible = this.active.length > 0;
    if (!this.motion) this.draw(0);
  }

  /** Läuft eine Daueranimation (niedrige Bildrate genügt)? */
  get animated(): boolean {
    return this.motion && this.active.length > 0;
  }

  /** Neu zeichnen höchstens mit der Bildrate der Daueranimationen (Geometrie neu bauen kostet). */
  tick(now: number): void {
    // Öfter als die Bildrate der Daueranimationen (Grafikqualität) wird ohnehin nicht gezeichnet.
    if (!this.animated || now - this.lastDraw < qualityParams().ambientMs) return;
    this.lastDraw = now;
    this.draw(now);
  }

  private draw(now: number): void {
    const r = this.radius;
    this.back.clear();
    this.front.clear();
    for (const c of this.active) {
      const st = AURAS[c]!;
      const breathe = this.motion ? 0.5 + 0.5 * Math.sin((now / st.period) * Math.PI * 2) : 0.5;
      // Schein: weicher Hof plus kräftiger Ring direkt am Rahmen (auch auf hellen Karten sichtbar).
      this.back
        .circle(0, 0, r * 1.32)
        .fill({ color: st.color, alpha: 0.1 + 0.08 * breathe })
        .circle(0, 0, r * 1.14)
        .fill({ color: st.color, alpha: 0.18 + 0.14 * breathe })
        .circle(0, 0, r * 1.07)
        .stroke({ width: Math.max(1.5, r * 0.07), color: st.color, alpha: 0.55 + 0.3 * breathe });
      if (!this.motion || !st.motion) continue;
      const phase = (now / st.period) % 1;
      const size = Math.max(2, r * st.size * 1.6);
      for (let i = 0; i < st.count; i++) {
        const q = particleAt(st.motion, i, st.count, phase, r);
        if (q.alpha <= 0.02) continue;
        drawShape(this.front, st.shape, q.x, q.y, size);
        this.front
          .fill({ color: st.color, alpha: q.alpha })
          .stroke({ width: Math.max(0.75, size * 0.25), color: 0x000000, alpha: q.alpha * 0.35 });
      }
    }
  }
}
