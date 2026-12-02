import { Sprite, Texture } from 'pixi.js';
import type { Scene } from '@vtt/shared';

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

/** Zeichnet den Nebel des Krieges per Canvas 2D (Aufdecken = Radieren) als eine Textur. */
export class FogLayer {
  readonly root = new Sprite();
  private last: { scene: Scene; isGm: boolean } | null = null;

  /** Neu zeichnen nur, wenn sich die Szene (neues Objekt vom Server) oder die Rolle ändert. */
  update(scene: Scene, isGm: boolean): void {
    if (this.last?.scene === scene && this.last.isGm === isGm) return;
    this.last = { scene, isGm };
    this.root.visible = scene.fog.enabled;
    if (!scene.fog.enabled) return;

    const scale = Math.min(1, MAX_TEXTURE / Math.max(scene.mapWidth, scene.mapHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(scene.mapWidth * scale));
    canvas.height = Math.max(1, Math.round(scene.mapHeight * scale));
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
      ctx.beginPath();
      for (let i = 0; i < shape.points.length; i += 2)
        ctx.lineTo(shape.points[i]!, shape.points[i + 1]!);
      ctx.closePath();
      ctx.fill();
    }

    const old = this.root.texture;
    this.root.texture = Texture.from(canvas);
    if (old !== Texture.EMPTY) old.destroy(true);
    this.root.width = scene.mapWidth;
    this.root.height = scene.mapHeight;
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
