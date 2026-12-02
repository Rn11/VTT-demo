import { Container, Graphics, Text } from 'pixi.js';
import { measure, type Scene } from '@vtt/shared';
import { t } from '../../i18n';

const LINE_COLOR = '#ebcf86';

/** Zeichnet eine Messlinie mit Beschriftung (Lineal und Figur ziehen). */
export class MeasureLayer {
  readonly root = new Container();
  private line = new Graphics();
  private label = new Text({
    text: '',
    style: {
      fontFamily: 'Inter Variable, system-ui, sans-serif',
      fontSize: 16,
      fill: '#ffffff',
      stroke: { color: '#000000', width: 4 },
    },
  });

  constructor() {
    this.label.anchor.set(0.5, 1.2);
    this.root.addChild(this.line, this.label);
    this.root.eventMode = 'none';
    this.root.visible = false;
  }

  show(scene: Scene, ax: number, ay: number, bx: number, by: number, zoom: number): void {
    const m = measure(ax, ay, bx, by, scene.gridSize, scene.gridDistance, scene.gridType);
    const w = 3 / zoom;
    this.line
      .clear()
      .moveTo(ax, ay)
      .lineTo(bx, by)
      .stroke({ width: w, color: LINE_COLOR })
      .circle(ax, ay, 4 / zoom)
      .fill(LINE_COLOR);
    this.label.text = t('measureLabel', {
      cells: String(m.cells),
      distance: m.distance.toLocaleString(),
      unit: scene.gridUnit,
    });
    this.label.scale.set(1 / zoom);
    this.label.position.set(bx, by);
    this.root.visible = true;
  }

  hide(): void {
    this.root.visible = false;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
