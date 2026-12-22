import { Container, Graphics } from 'pixi.js';
import { alignFrame, type AlignFrame, type GridType } from '@vtt/shared';
import type { Point } from '../../lib/tokenGroup';

const COLOR = '#ff7ad9';
/** Kürzere Rahmen (Bildschirmpixel) zählen als Klick. */
const MIN_FRAME_PX = 5;

/** Rahmen beim Ausrichten des Rasters: zeigt die Felder, die daraus entstehen. */
export class GridAlignLayer {
  readonly root = new Container();
  private box = new Graphics();
  private from: Point | null = null;
  private frame: AlignFrame | null = null;

  constructor() {
    this.root.addChild(this.box);
    this.root.eventMode = 'none';
  }

  down(p: Point): void {
    this.cancel();
    this.from = { x: p.x, y: p.y };
  }

  /** Rahmen nachziehen; false = kein Rahmen offen. */
  move(p: Point, cells: number, type: GridType, zoom: number): boolean {
    if (!this.from) return false;
    const f = alignFrame(this.from, p, cells, type);
    this.frame = f;
    this.box.clear().rect(f.x, f.y, f.w, f.h);
    for (let i = 1; i < cells; i++) {
      const d = i * f.size;
      this.box.moveTo(f.x + d, f.y).lineTo(f.x + d, f.y + f.h);
      if (type === 'square') this.box.moveTo(f.x, f.y + d).lineTo(f.x + f.w, f.y + d);
    }
    this.box.stroke({ width: 2 / zoom, color: COLOR });
    return true;
  }

  /** Rahmen schließen (null = keiner offen oder nur geklickt). */
  up(zoom: number): AlignFrame | null {
    const f = this.frame;
    this.cancel();
    return f && f.w * zoom >= MIN_FRAME_PX ? f : null;
  }

  cancel(): void {
    this.from = null;
    this.frame = null;
    this.box.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
