import { Container, Graphics } from 'pixi.js';
import { MIN_DOOR_LENGTH, WALL_MAX_POINTS, distanceToSegment, type Scene } from '@vtt/shared';
import { settingsFor, useDoorTool } from '../../lib/doorTool';
import { send } from '../../lib/socket';
import { useWallTool } from '../../lib/wallTool';

/** Mindestabstand (Kartenpixel) zwischen zwei Ecken eines Wandzugs. */
const MIN_STEP = 4;
const WALL_COLOR = '#e0b252';
/** Niedrige Wände: Fliegende kommen und sehen darüber. */
const LOW_WALL_COLOR = '#7fc4e8';
/** So nah (Bildschirmpixel) trifft ein Klick eine Wand. */
const PICK_PX = 14;
const PREVIEW_COLOR = '#ffdd88';
const DOOR_COLOR = '#8a5a2b';

type Point = { x: number; y: number };

/** Eingestellte Höhe für neue Wände und Türen (ohne Angabe bis zur Decke). */
function nextTop(): { top?: number } {
  const { top } = useWallTool.getState();
  return top === null ? {} : { top };
}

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
  private shown: Scene['walls'] = [];

  constructor(private sceneId: () => string | null) {
    this.root.eventMode = 'none';
    this.root.addChild(this.walls, this.preview);
  }

  get active(): boolean {
    return this.points.length > 0 || this.doorStart !== null;
  }

  /** Tür: Strecke aufziehen (drücken, ziehen, loslassen). */
  private doorStart: Point | null = null;

  doorDown(p: Point): void {
    this.doorStart = { x: Math.round(p.x), y: Math.round(p.y) };
    this.cursor = p;
    this.drawDoorPreview();
  }

  doorUp(): void {
    const a = this.doorStart;
    const b = this.cursor;
    const sceneId = this.sceneId();
    this.cancel();
    if (!a || !b || !sceneId || Math.hypot(b.x - a.x, b.y - a.y) < MIN_DOOR_LENGTH) return;
    const { kind, locked, settings } = useDoorTool.getState();
    send({
      type: 'walls.update',
      sceneId,
      addDoor: [a.x, a.y, Math.round(b.x), Math.round(b.y)],
      ...nextTop(),
      ...(kind !== 'door' ? { doorKind: kind } : {}),
      ...(locked && kind !== 'window' ? { doorLocked: true } : {}),
      doorSettings: settingsFor(kind, locked, settings),
    });
  }

  private drawDoorPreview(): void {
    const g = this.preview.clear();
    const a = this.doorStart;
    if (!a || !this.cursor) return;
    g.moveTo(a.x, a.y)
      .lineTo(this.cursor.x, this.cursor.y)
      .stroke({ width: 6, color: DOOR_COLOR, alpha: 0.9, cap: 'round' });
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
    const low = scene.walls.filter((w) => w[4] !== undefined);
    const full = scene.walls.filter((w) => w[4] === undefined);
    for (const [list, color] of [
      [full, WALL_COLOR],
      [low, LOW_WALL_COLOR],
    ] as const) {
      for (const [x1, y1, x2, y2] of list) this.walls.moveTo(x1, y1).lineTo(x2, y2);
      if (list.length) this.walls.stroke({ width, color, alpha: 0.9, cap: 'round' });
    }
  }

  /** Angeklicktem Wandstück die eingestellte Höhe geben. */
  private retop(p: Point, scale: number): void {
    const sceneId = this.sceneId();
    const near = this.shown
      .map((wall) => ({ wall, d: distanceToSegment(p.x, p.y, wall) }))
      .reduce<{ wall: Scene['walls'][number]; d: number } | null>(
        (best, x) => (!best || x.d < best.d ? x : best),
        null,
      );
    if (!sceneId || !near || near.d * scale > PICK_PX) return;
    const [x1, y1, x2, y2, before] = near.wall;
    const { top } = useWallTool.getState();
    if ((before ?? null) === top) return;
    send({ type: 'walls.update', sceneId, setTop: { wall: [x1, y1, x2, y2], top } });
  }

  /** `scale`: jetziger Zoom (für die Trefferweite). */
  down(p: Point, scale: number): void {
    if (useWallTool.getState().edit) return this.retop(p, scale);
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
    if (this.doorStart) this.drawDoorPreview();
    else this.drawPreview();
    return true;
  }

  finish(): void {
    const pts = this.points;
    const sceneId = this.sceneId();
    this.cancel();
    if (sceneId && pts.length >= 4) send({ type: 'walls.update', sceneId, add: pts, ...nextTop() });
  }

  cancel(): void {
    this.points = [];
    this.doorStart = null;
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
