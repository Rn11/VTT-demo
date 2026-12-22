import { Container, Graphics, Text } from 'pixi.js';
import {
  AREA_DEFAULT_COLOR,
  placedAreas,
  type Circle,
  type PlacedArea,
  type Scene,
  type Token,
} from '@vtt/shared';

const FILL_ALPHA = 0.13;
const RIM_ALPHA = 0.7;
/** Verdeckte Flächen (nur SL) blasser. */
const HIDDEN_ALPHA = 0.5;
const LABEL_SIZE = 13;
/** Schriftgröße großer Flächen relativ zum Radius (auch herausgezoomt lesbar). */
const LABEL_SHARE = 0.12;
/** Bei eckigen Formen steht der Name kleiner in der Mitte. */
const POLY_LABEL_SHARE = 0.06;

/** Umriss um den Nullpunkt (Auren folgen ihrer Figur, darum die Lage am Container). */
function drawArea(g: Graphics, c: Circle, color: string): void {
  if (c.poly)
    g.poly(
      c.poly.map((v, i) => v - (i % 2 ? c.y : c.x)),
      true,
    );
  else g.circle(0, 0, c.r);
  g.fill({ color, alpha: FILL_ALPHA }).stroke({ color, width: 2, alpha: RIM_ALPHA });
}

/** Bleibende Zauberflächen und Auren unter den Figuren; Auren folgen der gezeichneten Figur. */
export class AreaLayer {
  readonly root = new Container();
  private shapes = new Container();
  private preview = new Graphics();
  private auras: { view: Container; carrierId: string }[] = [];
  private key = '';

  constructor() {
    this.root.eventMode = 'none';
    this.root.addChild(this.shapes, this.preview);
  }

  sync(scene: Scene, tokens: readonly Token[]): void {
    const placed = placedAreas(scene, tokens);
    const key = placed
      .map(({ area: a, circle: c, carrierId }) => {
        const at = carrierId ?? `${c.x}:${c.y}`;
        return `${a.id}:${at}:${c.r}:${c.poly?.join() ?? ''}:${a.color}:${a.hidden}:${a.name}`;
      })
      .join('|');
    if (key === this.key) return;
    this.reset();
    this.key = key;
    for (const p of placed) this.draw(p);
  }

  private draw({ area, circle, carrierId }: PlacedArea): void {
    const view = new Container();
    const g = new Graphics();
    drawArea(g, circle, area.color);
    const share = circle.poly ? POLY_LABEL_SHARE : LABEL_SHARE;
    const label = new Text({
      text: area.name,
      style: {
        fontFamily: 'Inter Variable, sans-serif',
        fontSize: Math.max(LABEL_SIZE, circle.r * share),
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    label.anchor.set(0.5, circle.poly ? 0.5 : 0);
    label.y = circle.poly ? 0 : -circle.r + 3;
    label.alpha = 0.85;
    view.addChild(g, label);
    view.alpha = area.hidden ? HIDDEN_ALPHA : 1;
    view.position.set(circle.x, circle.y);
    this.shapes.addChild(view);
    if (carrierId) this.auras.push({ view, carrierId });
  }

  /** Auren an die gezeichnete Stelle ihrer Figur setzen (auch beim Ziehen und Gleiten). */
  follow(positionOf: (tokenId: string) => { x: number; y: number } | undefined): void {
    for (const { view, carrierId } of this.auras) {
      const p = positionOf(carrierId);
      if (p) view.position.set(p.x, p.y);
    }
  }

  showPreview(c: Circle, color = AREA_DEFAULT_COLOR): void {
    this.preview.clear().position.set(c.x, c.y);
    drawArea(this.preview, c, color);
  }

  hidePreview(): void {
    this.preview.clear();
  }

  private reset(): void {
    this.key = '';
    this.auras = [];
    for (const c of this.shapes.removeChildren()) c.destroy({ children: true });
  }

  clear(): void {
    this.reset();
    this.hidePreview();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
