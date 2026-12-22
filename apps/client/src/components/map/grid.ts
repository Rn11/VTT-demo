import type { Graphics } from 'pixi.js';
import { hexRadius, normalizeOffset, type Scene } from '@vtt/shared';

const LINE = { width: 1, color: '#000000', alpha: 0.35 };
/** Beim Ausrichten deutlich vom Kartenbild abgesetzt. */
const LINE_ALIGNING = { width: 1.5, color: '#ebcf86', alpha: 0.9 };

/** Raster der Szene samt Versatz zeichnen; beim Ausrichten auch, wenn es ausgeblendet ist. */
export function drawGrid(g: Graphics, scene: Scene, aligning: boolean): void {
  g.clear();
  if (!scene.gridVisible && !aligning) return;
  const { mapWidth: w, mapHeight: h, gridSize: size, gridType } = scene;
  const o = normalizeOffset(gridType, size, scene.gridOffsetX, scene.gridOffsetY);
  if (gridType === 'hex') drawHexGrid(g, w, h, size, o.x, o.y);
  else {
    for (let x = o.x; x <= w; x += size) g.moveTo(x, 0).lineTo(x, h);
    for (let y = o.y; y <= h; y += size) g.moveTo(0, y).lineTo(w, y);
  }
  g.stroke(aligning ? LINE_ALIGNING : LINE);
}

/** Zeichnet ein Hex-Raster (Spitze oben) über die Kartenfläche; (ox, oy) = Mitte eines Feldes. */
function drawHexGrid(
  g: Graphics,
  w: number,
  h: number,
  size: number,
  ox: number,
  oy: number,
): void {
  const R = hexRadius(size);
  const rowH = R * 1.5;
  // Der Versatz liegt unter zwei Zeilen: zwei Zeilen und zwei Felder Vorlauf decken den Rand.
  for (let row = -2; oy + row * rowH <= h + R; row++) {
    const cy = oy + row * rowH;
    if (cy + R / 2 < 0) continue;
    const start = ox - size - (row % 2 === 0 ? 0 : size / 2);
    for (let cx = start; cx <= w + size; cx += size) {
      if (cx + size / 2 < 0) continue;
      // Nur drei Kanten je Feld, die übrigen zeichnen die Nachbarn.
      g.moveTo(cx - size / 2, cy - R / 2)
        .lineTo(cx, cy - R)
        .lineTo(cx + size / 2, cy - R / 2)
        .lineTo(cx + size / 2, cy + R / 2);
    }
  }
}
