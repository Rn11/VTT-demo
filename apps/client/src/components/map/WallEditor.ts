import { Container, Graphics } from 'pixi.js';
import { WALL_MAX_POINTS, type Scene } from '@vtt/shared';
import { send } from '../../lib/socket';

/** Mindestabstand (Kartenpixel) zwischen zwei Ecken eines Wandzugs. */
const MIN_STEP = 4;
const WALL_COLOR = '#e0b252';
const PREVIEW_COLOR = '#ffdd88';

type Point = { x: number; y: number };

/**
 * Wände für die Spielleitung: vorhandene Wände anzeigen und neue Wandzüge zeichnen
 * (Klick = Ecke, Doppelklick/Enter = fertig, Esc = abbrechen).
 */
export class WallEditor {
  readonly root = new Container();
  private walls = new Graphics();
  private preview = new Graphics();
  private points: number[] = [];
  private cursor: Point | null = null;
  private key = '';
  private shown: readonly unknown[] | null = null;

  constructor(private sceneId: () => string | null) {
    this.root.eventMode = 'none';
    this.root.addChild(this.walls, this.preview);
  }

  get active(): boolean {
    return this.points.length > 0;
  }

  /** Vorhandene Wände zeichnen (nur SL; bei Spielern unsichtbar). */
  sync(scene: Scene, show: boolean, scale: number): void {
    this.root.visible = show;
    const width = Math.max(1.5, 3 / scale);
    const key = `${scene.id}|${show}|${width.toFixed(2)}`;
    if (key === this.key && scene.walls === this.shown) return;
    this.key = key;
    this.shown = scene.walls;
    this.walls.clear();
    if (!show) return;
    for (const [x1, y1, x2, y2] of scene.walls) this.walls.moveTo(x1, y1).lineTo(x2, y2);
    if (scene.walls.length)
      this.walls.stroke({ width, color: WALL_COLOR, alpha: 0.9, cap: 'round' });
  }

  down(p: Point): void {
    const n = this.points.length;
    if (n >= WALL_MAX_POINTS * 2) return;
    const far =
      n === 0 || Math.hypot(this.points[n - 2]! - p.x, this.points[n - 1]! - p.y) >= MIN_STEP;
    if (far) this.points.push(Math.round(p.x), Math.round(p.y));
    this.cursor = p;
    this.drawPreview();
  }

  move(p: Point): boolean {
    if (!this.active) return false;
    this.cursor = p;
    this.drawPreview();
    return true;
  }

  finish(): void {
    const pts = this.points;
    const sceneId = this.sceneId();
    this.cancel();
    if (sceneId && pts.length >= 4) send({ type: 'walls.update', sceneId, add: pts });
  }

  cancel(): void {
    this.points = [];
    this.cursor = null;
    this.preview.clear();
  }

  private drawPreview(): void {
    const g = this.preview.clear();
    const pts = this.points;
    if (pts.length === 0) return;
    g.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
    if (this.cursor) g.lineTo(this.cursor.x, this.cursor.y);
    g.stroke({ width: 3, color: PREVIEW_COLOR, alpha: 0.9, cap: 'round', join: 'round' });
    for (let i = 0; i < pts.length; i += 2) g.circle(pts[i]!, pts[i + 1]!, 4);
    g.fill({ color: PREVIEW_COLOR });
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
