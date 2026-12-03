import { Container, Graphics, Text } from 'pixi.js';
import type { Drawing, DrawingKind } from '@vtt/shared';
import { qualityParams } from '../../lib/quality';
import {
  conePolygon,
  isTemplateKind,
  pointInTemplate,
  seededRandom,
  templateSize,
} from './templates';
import { CastBurst } from './CastBurst';

/** Sichtbarkeit von SL-Zeichnungen für die SL selbst (zur Unterscheidung). */
const GM_ONLY_ALPHA = 0.55;
/** Funken je Schablone: nach Fläche, gedeckelt. */
const SPARKS_MIN = 6;
const SPARKS_MAX = 28;
/** Kartenpixel² Fläche je Funke. */
const SPARK_AREA = 2500;
/** Funken etwas früher neu berechnen als die `ambient`-Bildrate (Grafikqualität). */
const SPARK_SLACK_MS = 5;
/** Höchstens so viele Schablonen funkeln gleichzeitig (Schutz vor Überlast). */
const SPARK_TEMPLATES_MAX = 12;

/** Füllung einer Flächen-Schablone: weicher Kern, durchscheinende Fläche, klarer Rand. */
function drawTemplate(
  g: Graphics,
  kind: 'cone' | 'burst',
  p: readonly number[],
  color: string,
  width: number,
): void {
  const size = templateSize(p);
  const stroke = { width: Math.max(1.5, width / 2), color, alpha: 0.9, join: 'round' as const };
  if (kind === 'burst') {
    const [x0 = 0, y0 = 0] = p;
    for (const [k, a] of [
      [1, 0.14],
      [0.66, 0.1],
      [0.33, 0.1],
    ] as const)
      g.circle(x0, y0, size * k).fill({ color, alpha: a });
    g.circle(x0, y0, size).stroke(stroke);
    return;
  }
  g.poly(conePolygon(p), true).fill({ color, alpha: 0.18 }).stroke(stroke);
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = p;
  g.poly(conePolygon([x0, y0, x0 + (x1 - x0) * 0.55, y0 + (y1 - y0) * 0.55]), true).fill({
    color,
    alpha: 0.1,
  });
}

interface Spark {
  x: number;
  y: number;
  phase: number;
  speed: number;
  drift: number;
}

/** Sanft aufsteigende, funkelnde Punkte in einer Schablone. */
class TemplateSparks {
  readonly g = new Graphics();
  private sparks: Spark[];

  constructor(
    d: Drawing & { kind: 'cone' | 'burst' },
    private color: string,
  ) {
    const rnd = seededRandom(d.id);
    const size = templateSize(d.points);
    const area = d.kind === 'burst' ? Math.PI * size * size : size * size * 0.46;
    const n = Math.round(Math.min(SPARKS_MAX, Math.max(SPARKS_MIN, area / SPARK_AREA)));
    this.sparks = Array.from({ length: n }, () => ({
      ...pointInTemplate(d.kind, d.points, rnd(), rnd()),
      phase: rnd(),
      speed: 0.25 + rnd() * 0.35,
      drift: 6 + rnd() * 14,
    }));
    this.g.eventMode = 'none';
  }

  draw(now: number): void {
    const g = this.g.clear();
    const s = now / 1000;
    for (const sp of this.sparks) {
      const cycle = (s * sp.speed + sp.phase) % 1;
      const alpha = Math.sin(cycle * Math.PI) * 0.85;
      const x = sp.x + Math.sin((cycle + sp.phase) * Math.PI * 2) * 3;
      const y = sp.y - cycle * sp.drift;
      g.circle(x, y, 3.6).fill({ color: this.color, alpha: alpha * 0.4 });
      g.circle(x, y, 1.5).fill({ color: 0xffffff, alpha });
    }
  }
}

/** Zeichnet eine Form in eine Graphics (auch für die Vorschau). */
export function drawShape(
  g: Graphics,
  kind: Exclude<DrawingKind, 'text'>,
  p: readonly number[],
  color: string,
  width: number,
): void {
  const stroke = { width, color, cap: 'round' as const, join: 'round' as const };
  if (isTemplateKind(kind) && p.length >= 4) {
    drawTemplate(g, kind, p, color, width);
    return;
  }
  if (p.length < 4) {
    g.circle(p[0] ?? 0, p[1] ?? 0, width / 2).fill(color);
    return;
  }
  const [x0, y0, x1, y1] = p as [number, number, number, number];
  switch (kind) {
    case 'free':
      g.moveTo(x0, y0);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
      g.stroke(stroke);
      return;
    case 'line':
      g.moveTo(x0, y0).lineTo(x1, y1).stroke(stroke);
      return;
    case 'rect':
      g.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)).stroke(
        stroke,
      );
      return;
    case 'circle':
      g.circle(x0, y0, Math.hypot(x1 - x0, y1 - y0)).stroke(stroke);
      return;
  }
}

/** Liegt (x, y) innerhalb einer Schablone? Dann zählt sie für den Radierer als getroffen. */
function insideTemplate(d: Drawing, x: number, y: number): boolean {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = d.points;
  const size = templateSize(d.points);
  const dist = Math.hypot(x - x0, y - y0);
  if (dist > size) return false;
  if (d.kind === 'burst') return true;
  const diff = Math.atan2(y - y0, x - x0) - Math.atan2(y1 - y0, x1 - x0);
  return Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) <= Math.atan(0.5);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Abstand eines Punkts zur Kontur einer Zeichnung (für den Radierer). */
export function distanceTo(d: Drawing, x: number, y: number): number {
  const p = d.points;
  if (d.kind === 'text' || p.length < 4) return Math.hypot(x - p[0]!, y - p[1]!);
  if (isTemplateKind(d.kind)) return insideTemplate(d, x, y) ? 0 : Infinity;
  const [x0, y0, x1, y1] = p as [number, number, number, number];
  if (d.kind === 'circle')
    return Math.abs(Math.hypot(x - x0, y - y0) - Math.hypot(x1 - x0, y1 - y0));
  if (d.kind === 'rect') {
    const c = [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
    let best = Infinity;
    for (let i = 0; i < 8; i += 2)
      best = Math.min(best, distToSegment(x, y, c[i]!, c[i + 1]!, c[i + 2]!, c[i + 3]!));
    return best;
  }
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2)
    best = Math.min(best, distToSegment(x, y, p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!));
  return best;
}

/** Alle Zeichnungen einer Szene; neu aufgebaut nur für geänderte Objekte. */
export class DrawingLayer {
  readonly root = new Container();
  readonly preview = new Graphics();
  private views = new Map<string, { drawing: Drawing; view: Graphics | Text }>();
  private shapes = new Container();
  private sparks = new Map<string, TemplateSparks>();
  /** Funken an (aus bei „Weniger Bewegung“). */
  private sparkle = true;
  private lastSparkDraw = 0;
  /** Wirk-Effekte neu erschienener Schablonen. */
  private casts = new Map<string, CastBurst>();
  /** Erst nach dem ersten Abgleich gelten Schablonen als „neu gewirkt“ (nicht beim Laden). */
  private primed = false;

  constructor() {
    this.root.eventMode = 'none';
    this.root.addChild(this.shapes, this.preview);
  }

  sync(drawings: Drawing[], isGm: boolean): void {
    const seen = new Set<string>();
    for (const d of drawings) {
      seen.add(d.id);
      const known = this.views.get(d.id);
      if (known?.drawing === d) continue;
      known?.view.destroy();
      this.dropSparks(d.id);
      const view = this.build(d);
      view.alpha = isGm && d.gmOnly ? GM_ONLY_ALPHA : 1;
      this.shapes.addChild(view);
      this.views.set(d.id, { drawing: d, view });
      const room = this.sparks.size < SPARK_TEMPLATES_MAX;
      if ((d.kind === 'cone' || d.kind === 'burst') && view instanceof Graphics && room) {
        const fx = new TemplateSparks({ ...d, kind: d.kind }, d.color);
        view.addChild(fx.g);
        this.sparks.set(d.id, fx);
      }
      if (!known && this.primed && this.sparkle && isTemplateKind(d.kind) && d.points.length >= 4)
        this.cast(d.id, d.kind, d.points, d.color);
    }
    this.primed = true;
    for (const [id, v] of this.views)
      if (!seen.has(id)) {
        this.dropSparks(id);
        v.view.destroy();
        this.views.delete(id);
      }
  }

  private cast(id: string, kind: 'cone' | 'burst', points: readonly number[], color: string) {
    this.casts.get(id)?.g.destroy();
    const fx = new CastBurst(kind, points, color, id, performance.now());
    this.root.addChild(fx.g);
    this.casts.set(id, fx);
  }

  /** Wirk-Effekte weiterzeichnen (jedes Bild); true, solange einer läuft. */
  tickCasts(now: number): boolean {
    for (const [id, fx] of this.casts)
      if (!fx.draw(now)) {
        fx.g.destroy();
        this.casts.delete(id);
      }
    return this.casts.size > 0;
  }

  private dropSparks(id: string): void {
    this.sparks.get(id)?.g.destroy();
    this.sparks.delete(id);
  }

  /** Funken an- oder ausschalten. */
  setSparkle(on: boolean): void {
    if (on === this.sparkle) return;
    this.sparkle = on;
    for (const fx of this.sparks.values()) {
      fx.g.visible = on;
      if (!on) fx.g.clear();
    }
  }

  /** Braucht die Ebene laufend neue Bilder (Funken sichtbar)? */
  get animated(): boolean {
    return this.sparkle && this.sparks.size > 0;
  }

  /** Funken weiterbewegen. */
  tick(now: number): void {
    if (!this.animated || now - this.lastSparkDraw < qualityParams().ambientMs - SPARK_SLACK_MS)
      return;
    this.lastSparkDraw = now;
    for (const fx of this.sparks.values()) fx.draw(now);
  }

  private build(d: Drawing): Graphics | Text {
    if (d.kind === 'text') {
      const txt = new Text({
        text: d.text,
        style: {
          fontFamily: 'Inter Variable, system-ui, sans-serif',
          fontSize: 10 + d.width * 4,
          fill: d.color,
          stroke: { color: '#000000', width: 3 },
        },
      });
      txt.anchor.set(0, 0.5);
      txt.position.set(d.points[0] ?? 0, d.points[1] ?? 0);
      return txt;
    }
    const g = new Graphics();
    drawShape(g, d.kind, d.points, d.color, d.width);
    return g;
  }

  clear(): void {
    for (const fx of this.casts.values()) fx.g.destroy();
    this.casts.clear();
    this.primed = false;
    for (const fx of this.sparks.values()) fx.g.destroy();
    this.sparks.clear();
    for (const v of this.views.values()) v.view.destroy();
    this.views.clear();
    this.preview.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
