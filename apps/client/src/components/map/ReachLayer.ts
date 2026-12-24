import { Container, Graphics } from 'pixi.js';
import type { ReachZone } from '../../lib/reachZones';

const OWN_COLOR = '#ebcf86';
const FOE_COLOR = '#e0604f';

/** Nahkampfreichweite beim Ziehen einer Figur: dünner Rahmen je Reichweite, kaum gefüllt. */
export class ReachLayer {
  readonly root = new Container();
  private shape = new Graphics();

  constructor() {
    this.root.addChild(this.shape);
    this.root.eventMode = 'none';
  }

  show(zones: readonly ReachZone[], gridSize: number, zoom: number): void {
    this.shape.clear();
    for (const z of zones) {
      const half = (z.size / 2 + z.cells) * gridSize;
      const color = z.foe ? FOE_COLOR : OWN_COLOR;
      this.shape
        .roundRect(z.x - half, z.y - half, 2 * half, 2 * half, gridSize / 4)
        .fill({ color, alpha: 0.05 })
        .stroke({ width: 1.5 / zoom, color, alpha: 0.55 });
    }
  }

  hide(): void {
    this.shape.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
