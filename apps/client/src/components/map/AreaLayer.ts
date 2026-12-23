import { Container, Graphics, Text } from 'pixi.js';
import {
  AREA_DEFAULT_COLOR,
  circleOutline,
  inCircle,
  placedAreas,
  pointInPolygon,
  signedArea,
  traceOutlines,
  type Circle,
  type PlacedArea,
  type Scene,
  type Token,
} from '@vtt/shared';

const FILL_ALPHA = 0.13;
const RIM_ALPHA = 0.7;
/** Undurchsichtige Flächen (Nebelwolke): Die SL schaut besser hindurch. */
const OBSCURED_ALPHA = 0.6;
const OBSCURED_ALPHA_GM = 0.32;
/** Hitzeseite einer Wand: nur ein Hauch. */
const HEAT_ALPHA = 0.1;
/** Verdeckte Flächen (nur SL) blasser. */
const HIDDEN_ALPHA = 0.5;
const LABEL_SIZE = 13;
/** Schriftgröße großer Flächen relativ zum Radius (auch herausgezoomt lesbar). */
const LABEL_SHARE = 0.12;
/** Bei eckigen Formen steht der Name kleiner in der Mitte. */
const POLY_LABEL_SHARE = 0.06;

/** Umriss um den Nullpunkt (Auren folgen ihrer Figur, darum die Lage am Container). */
function drawArea(g: Graphics, c: Circle, color: string, alpha = FILL_ALPHA): void {
  const rim = { color, width: 2, alpha: RIM_ALPHA };
  if (c.inner) {
    drawBand(g, c, color, alpha);
    g.circle(0, 0, c.r).stroke(rim).circle(0, 0, c.inner).stroke(rim);
    return;
  }
  if (c.clip && c.clip.length > 1) {
    drawCloud(g, c, color, alpha);
    return;
  }
  if (c.poly || c.clip) g.poly(aroundCentre(c, c), true);
  else g.circle(0, 0, c.r);
  g.fill({ color, alpha }).stroke(rim);
}

const aroundCentre = (c: Circle, at: { x: number; y: number }): number[] =>
  circleOutline(c).map((v, i) => v - (i % 2 ? at.y : at.x));

/** Feinster Abstand der Prüfpunkte einer Wolke in Pixeln. */
const CLOUD_STEP = 6;

/** Wolke um die Ecke: Umrisse mit Löchern, wo sie einen Pfeiler umströmt. */
function drawCloud(g: Graphics, c: Circle, color: string, alpha: number): void {
  const loops = traceOutlines(c, CLOUD_STEP, (p) => inCircle(c, p)).map((poly) => ({
    area: signedArea(poly),
    points: poly.map((v, i) => v - (i % 2 ? c.y : c.x)),
  }));
  const holes = loops.filter((l) => l.area < 0);
  for (const outer of loops.filter((l) => l.area > 0)) {
    g.poly(outer.points, true).fill({ color, alpha });
    for (const hole of holes)
      if (pointInPolygon(outer.points, hole.points[0]!, hole.points[1]!))
        g.poly(hole.points, true).cut();
  }
  for (const { points } of loops)
    g.poly(points, true).stroke({ color, width: 2, alpha: RIM_ALPHA });
}

/** Ringfläche ohne Rand: Kreislinie so breit wie der Ring. */
function drawBand(g: Graphics, c: Circle, color: string, alpha: number): void {
  const inner = c.inner ?? 0;
  g.circle(0, 0, (c.r + inner) / 2).stroke({ color, width: c.r - inner, alpha });
}

/** Hitzeseite blass und ohne Rand neben der Wand (`at` = Mitte der Zeichnung). */
function drawHeat(g: Graphics, heat: Circle, at: Circle, color: string): void {
  if (heat.inner !== undefined) drawBand(g, heat, color, HEAT_ALPHA);
  else g.poly(aroundCentre(heat, at), true).fill({ color, alpha: HEAT_ALPHA });
}

const shapeKey = (c: Circle): string =>
  `${c.r}/${c.inner ?? ''}/${c.poly?.join() ?? ''}/${c.clip?.map((p) => p.poly.join()).join(';') ?? ''}`;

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

  sync(scene: Scene, tokens: readonly Token[], isGm: boolean): void {
    const placed = placedAreas(scene, tokens);
    const parts = placed
      .map(({ area: a, circle: c, heat, carrierId }) => {
        const at = carrierId ?? `${c.x}:${c.y}`;
        return `${a.id}:${at}:${c.r}:${shapeKey(c)}:${heat ? shapeKey(heat) : ''}:${a.color}:${a.hidden}:${a.obscures ?? false}:${a.name}`;
      })
      .join('|');
    const key = parts && `${isGm}|${parts}`;
    if (key === this.key) return;
    this.reset();
    this.key = key;
    for (const p of placed) this.draw(p, isGm);
  }

  private draw({ area, circle, heat, carrierId }: PlacedArea, isGm: boolean): void {
    const view = new Container();
    const g = new Graphics();
    if (heat) drawHeat(g, heat, circle, area.color);
    const dense = isGm ? OBSCURED_ALPHA_GM : OBSCURED_ALPHA;
    drawArea(g, circle, area.color, area.obscures ? dense : FILL_ALPHA);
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

  showPreview(c: Circle, color = AREA_DEFAULT_COLOR, heat?: Circle | null): void {
    this.preview.clear().position.set(c.x, c.y);
    if (heat) drawHeat(this.preview, heat, c, color);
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
