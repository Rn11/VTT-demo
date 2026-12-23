import { Sprite } from 'pixi.js';
import { fogCellPolygons, type Scene } from '@vtt/shared';
import { resizeCanvas, showCanvas } from './textures';

/** Größte Kantenlänge der Nebel-Textur; größere Karten werden verkleinert gezeichnet. */
const MAX_TEXTURE = 2048;
const FOG_COLOR = '#0b0907';
/** Spielleiter sieht durch den Nebel hindurch. */
const GM_ALPHA = 0.5;

/** Pinselstrich: runde Linie, einzelner Punkt als Kreis. */
function drawStroke(ctx: CanvasRenderingContext2D, points: readonly number[], radius: number) {
  ctx.beginPath();
  if (points.length === 2) {
    ctx.arc(points[0]!, points[1]!, radius, 0, 2 * Math.PI);
    ctx.fillStyle = FOG_COLOR;
    ctx.fill();
    return;
  }
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
  ctx.strokeStyle = FOG_COLOR;
  ctx.lineWidth = 2 * radius;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Rasterfelder als ein Pfad; der feine Rand schließt die Nähte zwischen Nachbarn. */
function drawCells(ctx: CanvasRenderingContext2D, cells: readonly number[][]) {
  ctx.beginPath();
  for (const c of cells) {
    ctx.moveTo(c[0]!, c[1]!);
    for (let i = 2; i < c.length; i += 2) ctx.lineTo(c[i]!, c[i + 1]!);
    ctx.closePath();
  }
  ctx.fillStyle = FOG_COLOR;
  ctx.fill();
  ctx.strokeStyle = FOG_COLOR;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Zeichnet den Nebel des Krieges per Canvas 2D (Aufdecken = Radieren) als eine Textur. */
export class FogLayer {
  readonly root = new Sprite();
  private canvas = document.createElement('canvas');
  private last: { scene: Scene; isGm: boolean } | null = null;

  /** Neu zeichnen nur, wenn sich die Szene (neues Objekt vom Server) oder die Rolle ändert. */
  update(scene: Scene, isGm: boolean): void {
    if (this.last?.scene === scene && this.last.isGm === isGm) return;
    this.last = { scene, isGm };
    this.root.visible = scene.fog.enabled;
    if (!scene.fog.enabled) return;

    const scale = Math.min(1, MAX_TEXTURE / Math.max(scene.mapWidth, scene.mapHeight));
    const { canvas } = this;
    resizeCanvas(
      this.root,
      canvas,
      Math.max(1, Math.round(scene.mapWidth * scale)),
      Math.max(1, Math.round(scene.mapHeight * scale)),
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.fillStyle = FOG_COLOR;
    ctx.fillRect(0, 0, scene.mapWidth, scene.mapHeight);
    for (const shape of scene.fog.shapes) {
      ctx.globalCompositeOperation = shape.op === 'reveal' ? 'destination-out' : 'source-over';
      if (shape.brush) {
        drawStroke(ctx, shape.points, shape.brush);
        continue;
      }
      if (shape.cell) {
        drawCells(ctx, fogCellPolygons(shape));
        continue;
      }
      ctx.beginPath();
      for (let i = 0; i < shape.points.length; i += 2)
        ctx.lineTo(shape.points[i]!, shape.points[i + 1]!);
      ctx.closePath();
      ctx.fill();
    }

    showCanvas(this.root, canvas, scene.mapWidth, scene.mapHeight);
    this.root.alpha = isGm ? GM_ALPHA : 1;
  }

  /** Ausblenden; beim nächsten `update` wird neu gezeichnet. */
  reset(): void {
    this.last = null;
    this.root.visible = false;
  }

  destroy(): void {
    this.root.destroy({ texture: true, textureSource: true });
  }
}
