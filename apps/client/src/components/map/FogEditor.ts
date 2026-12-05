import type { Graphics } from 'pixi.js';
import { FOG_BRUSH_MAX, FOG_BRUSH_MIN, REGION_MAX_POINTS, newRegionInput } from '@vtt/shared';
import { t } from '../../i18n';
import { send } from '../../lib/socket';
import { isBrushTool, useGame, type GameState, type MapTool } from '../../lib/store';

/** Mindestabstand (Kartenpixel) zwischen zwei Polygonecken bzw. Mindestgröße eines Rechtecks. */
const MIN_SHAPE_STEP = 4;
/** Kleinster Abstand zwischen Pinselpunkten (Kartenpixel). */
const BRUSH_MIN_STEP = 6;
/** Punkte je Pinsel-Nachricht (Server erlaubt 400 Koordinaten). */
const BRUSH_MAX_POINTS = 200;
const REVEAL_COLOR = '#ebcf86';
const HIDE_COLOR = '#9b2c2c';
const REGION_COLOR = '#8b6cd8';

type FogOp = 'reveal' | 'hide';
type Point = { x: number; y: number };
interface Brush {
  op: FogOp;
  radius: number;
  points: number[];
}
interface Shape {
  rect: boolean;
  points: number[];
  cursor: Point;
}

/** Formwerkzeuge (Rechteck/Polygon/Pinsel): Nebel und Regionen. */
export const isFogTool = (tool: MapTool) => tool.startsWith('fog-') || isRegionTool(tool);
export const isRegionTool = (tool: MapTool) => tool.startsWith('region-');
const fogOp = (tool: MapTool): FogOp => (tool.startsWith('fog-reveal') ? 'reveal' : 'hide');
const colorOf = (op: FogOp) => (op === 'reveal' ? REVEAL_COLOR : HIDE_COLOR);
const shapeColor = (tool: MapTool) => (isRegionTool(tool) ? REGION_COLOR : colorOf(fogOp(tool)));

/** Neue Region (schwieriges Gelände) senden; das Werkzeugfeld wählt sie danach aus. */
function createRegion(ctx: { state: GameState; sceneId: string }, points: number[]): void {
  const scene = ctx.state.scenes[ctx.sceneId];
  if (!scene) return;
  if (points.length > REGION_MAX_POINTS * 2) return;
  const name = `${t('regionDefaultName')} ${scene.regions.length + 1}`;
  send({ type: 'region.save', sceneId: ctx.sceneId, region: newRegionInput(points, name) });
}

/** Nebel bearbeiten: Rechteck, Polygon oder Pinsel – Vorschau zeichnen und an den Server schicken. */
export class FogEditor {
  private brush: Brush | null = null;
  private shape: Shape | null = null;

  constructor(
    private preview: Graphics,
    private scene: () => { state: GameState; sceneId: string } | null,
  ) {}

  get active(): boolean {
    return this.brush !== null || this.shape !== null;
  }

  get brushing(): boolean {
    return this.brush !== null;
  }

  /** Linke Taste auf der Karte. true = Nebelwerkzeug hat übernommen. */
  down(tool: MapTool, p: Point): boolean {
    if (isBrushTool(tool)) {
      this.startBrush(p);
      return true;
    }
    if (!isFogTool(tool)) return false;
    this.addShapePoint(tool, p);
    return true;
  }

  /** Mausbewegung. true = verarbeitet. */
  move(p: Point, buttons: number): boolean {
    if (this.brush) {
      // Loslassen verpasst (z. B. außerhalb des Fensters): Strich beenden.
      if (buttons === 0) this.finishBrush();
      else this.extendBrush(p);
      return true;
    }
    if (!this.shape) return false;
    this.shape.cursor = { x: p.x, y: p.y };
    this.drawShapePreview();
    return true;
  }

  up(): void {
    if (this.shape?.rect) this.finish();
    if (this.brush) this.finishBrush();
  }

  /** Zwei Finger = zoomen, kein Pinseltupfer. */
  dropBrush(): void {
    if (!this.brush) return;
    this.brush = null;
    this.preview.clear();
  }

  cancel(): void {
    this.shape = null;
    this.brush = null;
    this.preview.clear();
  }

  /** Polygon bzw. Rechteck abschließen und senden (Enter, Doppelklick, Loslassen). */
  finish(): void {
    const s = this.shape;
    const ctx = this.scene();
    const tool = useGame.getState().mapTool;
    const pts = this.shapePoints();
    this.cancel();
    if (!s || !ctx || !isFogTool(tool) || pts.length < 6) return;
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    const tiny =
      Math.max(...xs) - Math.min(...xs) < MIN_SHAPE_STEP ||
      Math.max(...ys) - Math.min(...ys) < MIN_SHAPE_STEP;
    if (tiny) return;
    if (isRegionTool(tool)) {
      createRegion(ctx, pts);
      return;
    }
    send({
      type: 'fog.update',
      sceneId: ctx.sceneId,
      add: { op: fogOp(tool), points: pts },
    });
  }

  private addShapePoint(tool: MapTool, p: Point): void {
    const rect = tool.endsWith('-rect');
    if (!this.shape) this.shape = { rect, points: [], cursor: { x: p.x, y: p.y } };
    const pts = this.shape.points;
    const n = pts.length;
    const far = n === 0 || Math.hypot(pts[n - 2]! - p.x, pts[n - 1]! - p.y) >= MIN_SHAPE_STEP;
    if (far && (!rect || n === 0)) pts.push(Math.round(p.x), Math.round(p.y));
    this.drawShapePreview();
  }

  /** Ecken der begonnenen Form inklusive Mauszeiger (Rechteck: vier Ecken). */
  private shapePoints(): number[] {
    const s = this.shape;
    if (!s || s.points.length === 0) return [];
    if (!s.rect) return s.points;
    const [x0, y0] = s.points as [number, number];
    const x1 = Math.round(s.cursor.x);
    const y1 = Math.round(s.cursor.y);
    return [x0, y0, x1, y0, x1, y1, x0, y1];
  }

  private drawShapePreview(): void {
    const s = this.shape;
    const pts = this.shapePoints();
    this.preview.clear();
    if (!s || pts.length === 0) return;
    const color = shapeColor(useGame.getState().mapTool);
    const all = s.rect ? pts : [...pts, s.cursor.x, s.cursor.y];
    this.preview.poly(all, true).fill({ color, alpha: 0.25 }).stroke({ width: 2, color });
  }

  private startBrush(p: Point): void {
    const ctx = this.scene();
    const scene = ctx?.state.scenes[ctx.sceneId];
    if (!ctx || !scene) return;
    const radius = Math.min(
      FOG_BRUSH_MAX,
      Math.max(FOG_BRUSH_MIN, (scene.gridSize * ctx.state.fogBrush) / 2),
    );
    const op = fogOp(ctx.state.mapTool);
    this.brush = { op, radius, points: [Math.round(p.x), Math.round(p.y)] };
    this.drawBrushPreview();
  }

  private extendBrush(p: Point): void {
    const b = this.brush;
    if (!b) return;
    const n = b.points.length;
    const step = Math.max(b.radius / 3, BRUSH_MIN_STEP);
    if (Math.hypot(b.points[n - 2]! - p.x, b.points[n - 1]! - p.y) < step) return;
    b.points.push(Math.round(p.x), Math.round(p.y));
    if (b.points.length >= BRUSH_MAX_POINTS * 2) {
      // Langer Strich: Teil schicken, am letzten Punkt weitermachen.
      const last = b.points.slice(-2);
      this.sendBrush(b);
      b.points = last;
    }
    this.drawBrushPreview();
  }

  private finishBrush(): void {
    const b = this.brush;
    this.dropBrush();
    if (b) this.sendBrush(b);
  }

  private sendBrush(b: Brush): void {
    const ctx = this.scene();
    if (!ctx) return;
    send({
      type: 'fog.update',
      sceneId: ctx.sceneId,
      add: { op: b.op, points: b.points, brush: b.radius },
    });
  }

  private drawBrushPreview(): void {
    const b = this.brush;
    this.preview.clear();
    if (!b) return;
    const color = colorOf(b.op);
    const [x0, y0] = b.points as [number, number];
    if (b.points.length === 2) {
      this.preview.circle(x0, y0, b.radius).fill({ color, alpha: 0.35 });
      return;
    }
    this.preview.moveTo(x0, y0);
    for (let i = 2; i < b.points.length; i += 2)
      this.preview.lineTo(b.points[i]!, b.points[i + 1]!);
    this.preview.stroke({ width: 2 * b.radius, color, alpha: 0.35, cap: 'round', join: 'round' });
  }
}
