import { Container, Graphics } from 'pixi.js';
import type { Scene, TableFrame, TableView } from '@vtt/shared';
import type { GameState } from '../../lib/store';
import { send } from '../../lib/socket';
import { clampCells, placeTable } from '../../lib/tableScreen';

const COLOR = '#7fd1ff';
const FRAME_PX = 2.5;
const CROSS_PX = 9;
/** Ohne verbundenen Bildschirm: Vorschau eines üblichen Fernsehers. */
const GUESSED = { width: 1920, height: 1080 };

interface Point {
  x: number;
  y: number;
}

/** Größe des Bildschirms auf dieser Szene in Kartenpixeln (ohne Meldung: geschätzt). */
export function frameOf(
  scene: Scene,
  view: TableView,
  frames: readonly TableFrame[],
): Pick<TableFrame, 'w' | 'h' | 'real'> {
  const here = frames.filter((f) => f.sceneId === scene.id);
  // Bei mehreren zählt der, auf den der Zoom der SL wirkt.
  const known = here.find((f) => !f.real) ?? here[0];
  if (known) return known;
  const spot = view.spots[scene.id];
  const { w, h } = placeTable(GUESSED, scene, { turn: view.turn, spot, fieldPx: null });
  return { w, h, real: false };
}

/** Rahmen des Tisch-Bildschirms auf der Karte der SL; Ziehen oder Klicken verschiebt ihn. */
export class TableFrameLayer {
  readonly root = new Container();
  private box = new Graphics();
  private scene: Scene | null = null;
  private view: TableView | null = null;
  private frames: readonly TableFrame[] = [];
  /** Mitte beim Ziehen und bis zur Antwort des Servers. */
  private center: Point | null = null;
  private grip: Point | null = null;
  /** Mitte vor dem Ziehen: Ein bloßer Klick in den Rahmen ändert nichts. */
  private start: Point | null = null;
  private zoom = 1;

  constructor() {
    this.root.addChild(this.box);
    this.root.eventMode = 'none';
  }

  sync(s: GameState, scene: Scene | null, zoom: number): void {
    const answered = this.view !== s.tableView;
    if (scene?.id !== this.scene?.id) this.cancel();
    else if (answered && !this.grip) this.center = null;
    this.scene = scene;
    this.view = s.tableView;
    this.frames = s.tableFrames;
    this.draw(zoom);
  }

  /** true = Werkzeug aktiv, der Klick gehört ihm. */
  down(p: Point, zoom: number): boolean {
    const at = this.middle();
    if (!at || !this.scene || !this.view) return false;
    const { w, h } = frameOf(this.scene, this.view, this.frames);
    const [halfW, halfH] = this.view.turn % 180 ? [h / 2, w / 2] : [w / 2, h / 2];
    const inside = Math.abs(p.x - at.x) <= halfW && Math.abs(p.y - at.y) <= halfH;
    // Außerhalb gedrückt: Rahmen springt dorthin.
    this.start = at;
    this.grip = inside ? { x: at.x - p.x, y: at.y - p.y } : { x: 0, y: 0 };
    if (!inside) this.move(p, zoom);
    return true;
  }

  move(p: Point, zoom: number): boolean {
    if (!this.grip || !this.scene) return false;
    const { mapWidth, mapHeight } = this.scene;
    const keep = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
    this.center = { x: keep(p.x + this.grip.x, mapWidth), y: keep(p.y + this.grip.y, mapHeight) };
    this.draw(zoom);
    return true;
  }

  up(): void {
    const { grip, center, start, scene, view } = this;
    this.grip = null;
    if (!grip || !center || !scene || !view) return;
    if (start?.x === center.x && start.y === center.y) return;
    const frame = frameOf(scene, view, this.frames);
    // Aus „ganze Karte“ wird ein fester Ausschnitt gleicher Größe.
    const cells =
      view.spots[scene.id]?.cells ?? (frame.real ? null : clampCells(frame.w / scene.gridSize));
    send({ type: 'screen.spot', sceneId: scene.id, spot: { ...center, cells } });
  }

  cancel(): void {
    this.grip = null;
    this.center = null;
    this.draw(this.zoom);
  }

  /** Strichbreiten beim Zoomen gleich halten. */
  rescale(zoom: number): void {
    if (zoom !== this.zoom) this.draw(zoom);
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }

  private middle(): Point | null {
    const { scene, view } = this;
    if (!scene || !view) return null;
    return this.center ?? view.spots[scene.id] ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
  }

  private draw(zoom: number): void {
    this.zoom = zoom;
    const g = this.box.clear();
    const at = this.middle();
    const { scene, view } = this;
    if (!at || !scene || !view) return;
    const here = this.frames.filter((f) => f.sceneId === scene.id);
    const shown = here.length ? here : [frameOf(scene, view, [])];
    this.root.position.set(at.x, at.y);
    this.root.rotation = (-view.turn * Math.PI) / 180;
    const alpha = here.length ? 1 : 0.5;
    for (const { w, h } of shown) {
      g.rect(-w / 2, -h / 2, w, h)
        .fill({ color: COLOR, alpha: 0.08 })
        .stroke({ width: FRAME_PX / zoom, color: COLOR, alpha });
      // Dicke Kante = unten am Bildschirm.
      g.moveTo(-w / 2, h / 2)
        .lineTo(w / 2, h / 2)
        .stroke({ width: (FRAME_PX * 2.5) / zoom, color: COLOR, alpha });
    }
    const arm = CROSS_PX / zoom;
    g.moveTo(-arm, 0).lineTo(arm, 0).moveTo(0, -arm).lineTo(0, arm);
    g.stroke({ width: FRAME_PX / zoom, color: COLOR, alpha });
  }
}
