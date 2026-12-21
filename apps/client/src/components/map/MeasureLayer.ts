import { Container, Graphics, Text } from 'pixi.js';
import { measure, type Scene } from '@vtt/shared';
import { t } from '../../i18n';

const LINE_COLOR = '#ebcf86';
const OVER_COLOR = '#e0604f';

/** Strecke auf dem Raster der Szene (samt Versatz). */
const measureOn = (scene: Scene, ax: number, ay: number, bx: number, by: number) =>
  measure(ax, ay, bx, by, scene.gridSize, scene.gridDistance, scene.gridType, {
    x: scene.gridOffsetX,
    y: scene.gridOffsetY,
  });

/** Bewegungsbudget im Kampf für die Pfadanzeige. */
export interface PathBudget {
  /** Kosten des Pfads (m, Serverregel). */
  cost: number;
  /** Übrige Bewegung vor diesem Pfad (m). */
  left: number;
  format: (n: number) => string;
}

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
    const m = measureOn(scene, ax, ay, bx, by);
    const w = 3 / zoom;
    this.line
      .clear()
      .moveTo(ax, ay)
      .lineTo(bx, by)
      .stroke({ width: w, color: LINE_COLOR })
      .circle(ax, ay, 4 / zoom)
      .fill(LINE_COLOR);
    this.label.style.fill = '#ffffff';
    this.label.text = t('measureLabel', {
      cells: String(m.cells),
      distance: m.distance.toLocaleString(),
      unit: scene.gridUnit,
    });
    this.label.scale.set(1 / zoom);
    this.label.position.set(bx, by);
    this.root.visible = true;
  }

  /** Bewegungspfad mit Wegpunkten: Teilstrecken summiert, im Kampf mit Restbewegung. */
  showPath(
    scene: Scene,
    points: readonly { x: number; y: number }[],
    zoom: number,
    budget: PathBudget | null,
  ): void {
    if (points.length < 2) return this.hide();
    let cells = 0;
    let distance = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const m = measureOn(scene, a.x, a.y, b.x, b.y);
      cells += m.cells;
      distance += m.distance;
    }
    const over = budget !== null && budget.cost > budget.left + 0.01;
    const color = over ? OVER_COLOR : LINE_COLOR;
    const w = 3 / zoom;
    const first = points[0]!;
    this.line.clear().moveTo(first.x, first.y);
    for (const p of points.slice(1)) this.line.lineTo(p.x, p.y);
    this.line
      .stroke({ width: w, color })
      .circle(first.x, first.y, 4 / zoom)
      .fill(color);
    // Wegpunkte als Ringe.
    for (const p of points.slice(1, -1))
      this.line
        .circle(p.x, p.y, 6 / zoom)
        .stroke({ width: w, color })
        .circle(p.x, p.y, 2 / zoom)
        .fill(color);
    let text = t('measureLabel', {
      cells: String(cells),
      distance: (Math.round(distance * 100) / 100).toLocaleString(),
      unit: scene.gridUnit,
    });
    if (budget)
      text += `\n${t('pathLeft', { left: budget.format(Math.max(0, Math.round((budget.left - budget.cost) * 10) / 10)) })}`;
    this.label.text = text;
    this.label.style.fill = over ? OVER_COLOR : '#ffffff';
    this.label.scale.set(1 / zoom);
    const end = points.at(-1)!;
    this.label.position.set(end.x, end.y);
    this.root.visible = true;
  }

  hide(): void {
    this.root.visible = false;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
