import type { Graphics } from 'pixi.js';
import {
  PAINT_MAX_CELLS,
  cellAt,
  cellCenter,
  cellCorners,
  cellKey,
  cellLine,
  cellSpec,
  pairsOfCells,
  type Cell,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import type { MapTool } from '../../lib/store';
import { TERRAIN_COLORS, useTravelTool } from '../../lib/travel';

const REVEAL_COLOR = '#ebcf86';
const HIDE_COLOR = '#9b2c2c';
/** Radierer: zurück zum üblichen Gelände. */
const RESET_COLOR = '#ffffff';

type Point = { x: number; y: number };
type PaintTool = 'fog-reveal-cell' | 'fog-hide-cell' | 'travel-terrain';

const isPaintTool = (tool: MapTool): tool is PaintTool =>
  tool === 'fog-reveal-cell' || tool === 'fog-hide-cell' || tool === 'travel-terrain';

interface Stroke {
  tool: PaintTool;
  scene: Scene;
  last: Cell;
  cells: Map<string, Cell>;
}

function sendStroke({ tool, scene, cells }: Stroke): void {
  const list = [...cells.values()];
  const { paint } = useTravelTool.getState();
  for (let i = 0; i < list.length; i += PAINT_MAX_CELLS) {
    const at = pairsOfCells(list.slice(i, i + PAINT_MAX_CELLS));
    if (tool === 'travel-terrain')
      send({ type: 'travel.paint', sceneId: scene.id, terrain: paint, at });
    else {
      const op = tool === 'fog-reveal-cell' ? 'reveal' : 'hide';
      send({ type: 'fog.update', sceneId: scene.id, cells: { op, at } });
    }
  }
}

/** Werkzeuge auf einzelnen Rasterfeldern: Nebel und Gelände malen, Reiseziel wählen (nur SL). */
export class CellTool {
  private stroke: Stroke | null = null;

  constructor(
    private preview: Graphics,
    private scene: () => Scene | undefined,
  ) {}

  /** Linke Taste auf der Karte. true = Werkzeug hat übernommen. */
  down(tool: MapTool, p: Point): boolean {
    const paints = isPaintTool(tool);
    if (!paints && tool !== 'travel-go') return false;
    const scene = this.scene();
    if (!scene) return true;
    if (!paints) {
      useTravelTool.getState().set({ target: { sceneId: scene.id, x: p.x, y: p.y } });
      return true;
    }
    const cell = cellAt(p, cellSpec(scene));
    this.stroke = { tool, scene, last: cell, cells: new Map([[cellKey(cell), cell]]) };
    this.draw();
    return true;
  }

  /** Mausbewegung. true = verarbeitet. */
  move(p: Point, buttons: number): boolean {
    const s = this.stroke;
    if (!s) return false;
    // Loslassen verpasst (z. B. außerhalb des Fensters): Strich beenden.
    if (buttons === 0) {
      this.up();
      return true;
    }
    const spec = cellSpec(s.scene);
    const cell = cellAt(p, spec);
    // Schnelle Bewegung: Felder dazwischen mitnehmen.
    const between = cellLine(s.last, cell, spec);
    if (between.length === 0) return true;
    const added = between.map((c) => [cellKey(c), c] as const);
    this.stroke = { ...s, last: cell, cells: new Map([...s.cells, ...added]) };
    this.draw();
    return true;
  }

  up(): void {
    const s = this.stroke;
    this.cancel();
    if (s) sendStroke(s);
  }

  /** Zweiter Finger, Esc oder anderes Werkzeug: Strich verwerfen. */
  cancel(): void {
    if (!this.stroke) return;
    this.stroke = null;
    this.preview.clear();
  }

  private draw(): void {
    const s = this.stroke;
    this.preview.clear();
    if (!s) return;
    const { paint } = useTravelTool.getState();
    const color =
      s.tool === 'travel-terrain'
        ? paint
          ? TERRAIN_COLORS[paint]
          : RESET_COLOR
        : s.tool === 'fog-reveal-cell'
          ? REVEAL_COLOR
          : HIDE_COLOR;
    const spec = cellSpec(s.scene);
    for (const c of s.cells.values())
      this.preview.poly(cellCorners(cellCenter(c, spec), spec), true);
    this.preview.fill({ color, alpha: 0.45 });
  }
}
