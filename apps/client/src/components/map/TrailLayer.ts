import { Graphics } from 'pixi.js';
import { easeOut } from '../../lib/easing';

/** Wie lange ein Fußabdruck sichtbar bleibt (ms). */
export const PRINT_MS = 2600;
/** Staubwölkchen beim Auftreten (ms). */
const DUST_MS = 450;
/** Höchstzahl gleichzeitiger Abdrücke (Zeichenlast begrenzen). */
export const MAX_PRINTS = 160;
/** Abdruckgröße je Rasterfeld (bei Figurgröße 1). */
const PRINT_SCALE = 0.16;
/** Schrittlänge in Abdruckgrößen. */
const STRIDE = 3.2;
const PRINT_COLOR = 0x2a2118;
const DUST_COLOR = 0xd9c9a8;

export interface Print {
  x: number;
  y: number;
  /** Laufrichtung (Bogenmaß). */
  angle: number;
  size: number;
  born: number;
}

/** Laufzustand einer Figur: letzter Punkt, angefangene Strecke, nächster Fuß. */
export interface Walker {
  x: number;
  y: number;
  carry: number;
  side: 1 | -1;
}

/** Größe eines Abdrucks für Rastergröße und Figurgröße. */
export function printSize(gridSize: number, tokenSize: number): number {
  return gridSize * PRINT_SCALE * Math.sqrt(Math.max(0.25, tokenSize));
}

/**
 * Figur ist von (w.x, w.y) nach (x, y) gelaufen: alle `stride` ein Abdruck, abwechselnd
 * links und rechts der Laufrichtung. Reine Rechnung (testbar).
 */
export function walk(
  w: Walker,
  x: number,
  y: number,
  size: number,
  now: number,
): { walker: Walker; prints: Print[] } {
  const dx = x - w.x;
  const dy = y - w.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { walker: w, prints: [] };
  const stride = size * STRIDE;
  const angle = Math.atan2(dy, dx);
  const ux = dx / dist;
  const uy = dy / dist;
  const prints: Print[] = [];
  let side = w.side;
  let at = stride - w.carry;
  while (at <= dist) {
    const off = side * size * 0.45;
    prints.push({
      x: w.x + ux * at - uy * off,
      y: w.y + uy * at + ux * off,
      angle,
      size,
      born: now,
    });
    side = side === 1 ? -1 : 1;
    at += stride;
  }
  return { walker: { x, y, carry: dist - (at - stride), side }, prints };
}

/** Deckkraft eines Abdrucks im Alter `age` (ms): kurz einsinken, dann langsam verblassen. */
export function printAlpha(age: number): number {
  if (age < 0 || age >= PRINT_MS) return 0;
  const t = age / PRINT_MS;
  return Math.min(1, age / 120) * (1 - easeOut(t) ** 1.5) * 0.62;
}

/**
 * Fußspur hinter laufenden Figuren (Ziehen oder Gleiten): Abdrücke mit kleinem Staubwölkchen,
 * die nach und nach verblassen. Liegt unter Figuren, Dunkelheit und Nebel; reine Darstellung.
 */
export class TrailLayer {
  readonly root = new Graphics();
  private walkers = new Map<string, Walker>();
  private prints: Print[] = [];

  constructor() {
    this.root.eventMode = 'none';
  }

  /** Neuer Stand einer Figur; nur wer gerade läuft, hinterlässt Abdrücke. */
  follow(id: string, x: number, y: number, moving: boolean, size: number, now: number): void {
    const w = this.walkers.get(id);
    if (!moving || !w) {
      // Nur bei Änderung neu anlegen (läuft jedes Bild für jede Figur).
      if (!w || w.x !== x || w.y !== y || w.carry !== 0)
        this.walkers.set(id, { x, y, carry: 0, side: w?.side ?? 1 });
      return;
    }
    const step = walk(w, x, y, size, now);
    this.walkers.set(id, step.walker);
    if (step.prints.length) this.prints = [...this.prints, ...step.prints].slice(-MAX_PRINTS);
  }

  /** Figuren, die nicht mehr da sind, vergessen. */
  keep(ids: ReadonlySet<string>): void {
    for (const id of this.walkers.keys()) if (!ids.has(id)) this.walkers.delete(id);
  }

  /** Alles weg (Szenenwechsel, weniger Bewegung). */
  clear(): void {
    this.walkers.clear();
    if (this.prints.length) {
      this.prints = [];
      this.root.clear();
    }
  }

  /** Anzahl bekannter Figuren. */
  get walkerCount(): number {
    return this.walkers.size;
  }

  get busy(): boolean {
    return this.prints.length > 0;
  }

  /** Zeichnet alle Abdrücke neu; true, solange noch welche sichtbar sind. */
  tick(now: number): boolean {
    if (!this.prints.length) return false;
    this.prints = this.prints.filter((p) => now - p.born < PRINT_MS);
    const g = this.root.clear();
    for (const p of this.prints) drawPrint(g, p, now - p.born);
    return this.prints.length > 0;
  }

  destroy(): void {
    this.root.destroy();
  }
}

/** Gedrehte Ellipse als Vieleck (Graphics kann Ellipsen nicht drehen). */
function ellipse(cx: number, cy: number, rx: number, ry: number, angle: number): number[] {
  const pts: number[] = [];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    pts.push(cx + ex * c - ey * s, cy + ex * s + ey * c);
  }
  return pts;
}

/** Stiefelabdruck (Sohle + Absatz) und ein kurzes Staubwölkchen. */
function drawPrint(g: Graphics, p: Print, age: number): void {
  const alpha = printAlpha(age);
  const { x, y, angle, size } = p;
  const fx = Math.cos(angle) * size;
  const fy = Math.sin(angle) * size;
  g.poly(ellipse(x + fx * 0.35, y + fy * 0.35, size * 0.62, size * 0.4, angle)).fill({
    color: PRINT_COLOR,
    alpha,
  });
  g.poly(ellipse(x - fx * 0.6, y - fy * 0.6, size * 0.34, size * 0.3, angle)).fill({
    color: PRINT_COLOR,
    alpha,
  });
  if (age < DUST_MS) {
    const t = age / DUST_MS;
    g.circle(x, y, size * (0.6 + easeOut(t) * 1.4)).fill({
      color: DUST_COLOR,
      alpha: 0.3 * (1 - t),
    });
  }
}
