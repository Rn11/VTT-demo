import { Graphics } from 'pixi.js';
import type { Token } from '@vtt/shared';
import { easeOut } from '../../lib/easing';

/** Dauer des Fallens (ms): Risse ziehen sich über das Bild, Rauch steigt auf. */
export const FALL_MS = 800;
/** Rauchwölkchen beim Fallen. */
const PUFFS = 4;
/** Abgedunkeltes Bild gefallener Figuren. */
export const FALLEN_TINT = 0x6f6a64;

/** Figur ist gefallen: Zustand „tot“ oder Lebenspunkte auf 0 (nur mit Höchstwert). */
export function isFallen(tok: Pick<Token, 'hp' | 'hpMax' | 'conditions' | 'health'>): boolean {
  if (tok.conditions.includes('dead') || tok.health === 'down') return true;
  return tok.hp !== null && Boolean(tok.hpMax) && tok.hp <= 0;
}

/** Fortschritt der beiden Schnitte (0..1) zum Zeitpunkt t ∈ [0, 1]: erst der eine, dann der andere. */
export function slashProgress(t: number): [number, number] {
  const c = (v: number) => Math.max(0, Math.min(1, v));
  return [easeOut(c(t / 0.45)), easeOut(c((t - 0.3) / 0.45))];
}

/**
 * Markierung gefallener Figuren über dem Bild: dunkle Vignette und zwei Schnitte (X).
 * Beim Fallen zeichnen sich die Schnitte ein und Rauch steigt auf; sonst ein festes Bild.
 */
export class FallenMark {
  readonly g = new Graphics();
  private fallen = false;
  private start = -Infinity;
  private radius = 0;

  constructor() {
    this.g.eventMode = 'none';
    this.g.visible = false;
  }

  /** Neuer Stand; `animate` spielt das Fallen ab, wenn die Figur gerade erst fällt. */
  set(fallen: boolean, r: number, animate: boolean, now: number): void {
    const wasFallen = this.fallen;
    this.fallen = fallen;
    this.g.visible = fallen;
    if (!fallen) {
      this.g.clear();
      this.start = -Infinity;
      return;
    }
    if (!wasFallen && animate) this.start = now;
    if (r !== this.radius || !wasFallen) {
      this.radius = r;
      this.draw(this.running(now) ? (now - this.start) / FALL_MS : 1);
    }
  }

  private running(now: number): boolean {
    return this.fallen && now - this.start < FALL_MS;
  }

  /** Ein Animationsschritt; true, solange das Fallen läuft (inkl. Endbild, damit es gezeichnet wird). */
  tick(now: number): boolean {
    if (!this.fallen || this.start === -Infinity) return false;
    const t = (now - this.start) / FALL_MS;
    if (t >= 1) this.start = -Infinity;
    this.draw(Math.min(1, t));
    return true;
  }

  private draw(t: number): void {
    const r = this.radius;
    const g = this.g.clear();
    const inner = r * 0.9;
    g.circle(0, 0, inner).fill({ color: 0x000000, alpha: 0.38 * easeOut(Math.min(1, t * 2)) });
    const reach = inner * 0.62;
    const [a, b] = slashProgress(t);
    const width = Math.max(2, r * 0.13);
    for (const [p, dir] of [
      [a, 1],
      [b, -1],
    ] as const) {
      if (p <= 0) continue;
      const x0 = -reach * dir;
      const y0 = -reach;
      const x1 = x0 + 2 * reach * dir * p;
      const y1 = y0 + 2 * reach * p;
      g.moveTo(x0, y0)
        .lineTo(x1, y1)
        .stroke({ width: width * 1.5, color: 0x000000, alpha: 0.55, cap: 'round' });
      g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width, color: 0xa3231b, alpha: 0.95, cap: 'round' });
    }
    if (t >= 1) return;
    // Rauch: dunkle Wölkchen steigen auf und verwehen.
    const e = easeOut(t);
    for (let i = 0; i < PUFFS; i++) {
      const ang = (i / PUFFS) * Math.PI * 2 + 0.6;
      const d = r * (0.3 + 0.7 * e);
      g.circle(
        Math.cos(ang) * d,
        Math.sin(ang) * d * 0.6 - r * 0.9 * e,
        r * (0.12 + 0.18 * e),
      ).fill({
        color: 0x2a2622,
        alpha: 0.45 * (1 - t),
      });
    }
  }
}
