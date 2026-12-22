import {
  inMoveRange,
  isDirected,
  snapToGrid,
  type AreaGeometry,
  type Scene,
  type SpellArea,
} from '@vtt/shared';
import type { AreaDraft } from '../../lib/store';

type Point = { x: number; y: number };
type Grid = Pick<Scene, 'gridSize' | 'gridVisible' | 'gridType' | 'gridOffsetX' | 'gridOffsetY'>;

/** Stelle und Richtung zum Senden (`area.cast`). */
export interface AreaSpot {
  at: Point;
  angle?: number;
}

/** Anfang bzw. Mitte einer Fläche am Zeiger: Würfel und Linie rasten ein. */
function anchor(a: Pick<AreaGeometry, 'shape' | 'cells'>, p: Point, grid: Grid): Point {
  if (a.shape === 'line') return snapToGrid(p, 1, grid);
  if (a.shape === 'cube') return snapToGrid(p, a.cells, grid);
  return round(p);
}

/** Liegende Fläche versetzen: neue Lage (Form und Richtung bleiben) und ob sie erlaubt ist. */
export function movedArea(
  a: SpellArea,
  p: Point,
  grid: Grid,
  isGm: boolean,
): { area: SpellArea; ok: boolean } {
  const at = anchor(a, p, grid);
  return { area: { ...a, ...at }, ok: isGm || inMoveRange(a, at, grid) };
}

const round = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

/** Richtung in Grad, auf eine Nachkommastelle. */
const angleOf = (from: Point, to: Point): number =>
  Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 1800) / Math.PI) / 10;

/**
 * Zauberfläche setzen (ohne Pixi, testbar). Kreis und Würfel: ein Klick. Kegel und Linie: vom
 * Anfang in die Richtung ziehen, oder erst den Anfang und dann die Richtung anklicken. Würfel und
 * Linie rasten am Raster ein.
 */
export class AreaPlacer {
  private origin: Point | null = null;
  /** Erster Druckpunkt; der Anfang selbst kann eingerastet daneben liegen. */
  private pressedAt: Point = { x: 0, y: 0 };
  private last: Point = { x: 0, y: 0 };
  private pressed = false;

  reset(): void {
    this.origin = null;
    this.pressed = false;
  }

  down(p: Point, draft: AreaDraft, grid: Grid): AreaSpot | null {
    this.last = p;
    if (!isDirected(draft.shape)) return this.spot(draft, grid);
    this.pressed = true;
    if (!this.origin) {
      this.origin = this.start(draft, grid);
      this.pressedAt = p;
    }
    return null;
  }

  move(p: Point): void {
    this.last = p;
  }

  /** Loslassen: Richtung steht fest, sobald der Zeiger ein halbes Feld vom Druckpunkt weg ist. */
  up(draft: AreaDraft, grid: Grid): AreaSpot | null {
    if (!this.pressed || !this.origin) return null;
    this.pressed = false;
    return this.aimed(grid) ? this.spot(draft, grid) : null;
  }

  /** Was gerade gesetzt würde, für die Vorschau. */
  preview(draft: AreaDraft, grid: Grid): AreaGeometry {
    const { at, angle } = this.spot(draft, grid);
    return { shape: draft.shape, cells: draft.cells, width: draft.width, ...at, angle };
  }

  private aimed(grid: Grid): boolean {
    const from = this.pressedAt;
    const moved = Math.hypot(this.last.x - from.x, this.last.y - from.y);
    return this.origin !== null && moved >= grid.gridSize / 2;
  }

  private start(draft: AreaDraft, grid: Grid): Point {
    return anchor(draft, this.last, grid);
  }

  private spot(draft: AreaDraft, grid: Grid): AreaSpot {
    if (!isDirected(draft.shape)) return { at: this.start(draft, grid) };
    const at = this.origin ?? this.start(draft, grid);
    return { at, angle: this.aimed(grid) ? angleOf(at, this.last) : 0 };
  }
}
