import { Container, Graphics } from 'pixi.js';
import type { GridPlacement, Scene } from '@vtt/shared';
import type { Segment } from '../../lib/mapScan/walls';
import { pickProposal, proposalsIn } from '../../lib/mapScan/proposal';
import { chosenGrid, proposalsFor, removeProposals, useMapScan } from '../../lib/mapScan/tool';

const WALL_COLOR = '#3fe0ff';
const GRID_COLOR = '#ff7ad9';
const FRAME_COLOR = '#ff6b6b';
/** So nah (Bildschirmpixel) trifft ein Klick einen Vorschlag. */
const PICK_PX = 14;
/** Kürzere Rahmen (Bildschirmpixel) zählen als Klick. */
const MIN_FRAME_PX = 6;

type Point = { x: number; y: number };

const samePlacement = (a: GridPlacement, b: GridPlacement) =>
  a.gridSize === b.gridSize && a.gridOffsetX === b.gridOffsetX && a.gridOffsetY === b.gridOffsetY;

/** Vorgeschlagene Wände und Raster auf der Karte; Klick oder Rahmen löscht Falsches. */
export class ScanLayer {
  readonly root = new Container();
  private grid = new Graphics();
  private walls = new Graphics();
  private frame = new Graphics();
  private scene: Scene | null = null;
  private shown: Segment[] = [];
  private from: Point | null = null;
  private to: Point | null = null;
  private drawn: unknown[] = [];

  constructor() {
    this.root.eventMode = 'none';
    this.root.addChild(this.grid, this.walls, this.frame);
  }

  /** `scene` null = Werkzeug nicht aktiv. */
  sync(scene: Scene | null, zoom: number): void {
    this.scene = scene;
    this.root.visible = scene !== null;
    if (!scene) {
      this.cancel();
      this.drawn = [];
      return;
    }
    const s = useMapScan.getState();
    const width = Math.max(1.5, 3 / zoom);
    const state = [scene, s.key, s.found, s.removed, s.grids, s.gridSize, width.toFixed(2)];
    if (state.every((v, i) => v === this.drawn[i])) return;
    this.drawn = state;
    this.shown = proposalsFor(s, scene);
    this.walls.clear();
    for (const [x1, y1, x2, y2] of this.shown) this.walls.moveTo(x1, y1).lineTo(x2, y2);
    if (this.shown.length)
      this.walls.stroke({ width: width * 1.3, color: WALL_COLOR, cap: 'round' });
    this.drawGrid(scene, chosenGrid(s), width);
  }

  private drawGrid(scene: Scene, g: GridPlacement | null, width: number): void {
    this.grid.clear();
    if (!g || samePlacement(g, scene)) return;
    const { mapWidth: w, mapHeight: h } = scene;
    for (let x = g.gridOffsetX; x <= w; x += g.gridSize) this.grid.moveTo(x, 0).lineTo(x, h);
    for (let y = g.gridOffsetY; y <= h; y += g.gridSize) this.grid.moveTo(0, y).lineTo(w, y);
    this.grid.stroke({ width: width / 2, color: GRID_COLOR, alpha: 0.45 });
  }

  down(p: Point): void {
    this.from = { x: p.x, y: p.y };
    this.to = this.from;
  }

  /** Rahmen nachziehen; false = keiner offen. */
  move(p: Point, zoom: number): boolean {
    if (!this.from) return false;
    this.to = { x: p.x, y: p.y };
    const { from, to } = this;
    this.frame
      .clear()
      .rect(
        Math.min(from.x, to.x),
        Math.min(from.y, to.y),
        Math.abs(to.x - from.x),
        Math.abs(to.y - from.y),
      )
      .stroke({ width: 2 / zoom, color: FRAME_COLOR });
    return true;
  }

  up(zoom: number): void {
    const { from, to, scene } = this;
    this.cancel();
    if (!from || !to || !scene) return;
    const clicked = Math.hypot(to.x - from.x, to.y - from.y) * zoom < MIN_FRAME_PX;
    removeProposals(
      clicked
        ? pickProposal(this.shown, from, PICK_PX / zoom, scene.gridSize)
        : proposalsIn(this.shown, from, to),
    );
  }

  cancel(): void {
    this.from = null;
    this.to = null;
    this.frame.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
