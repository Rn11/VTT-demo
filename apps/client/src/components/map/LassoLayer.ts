import { Container, Graphics } from 'pixi.js';
import { insideFrame, type Point } from '../../lib/tokenGroup';

const COLOR = '#ebcf86';
/** Kürzere Rahmen (Bildschirmpixel) zählen als Klick. */
const MIN_FRAME_PX = 5;

type Item = Point & { id: string };

/** Auswahlrahmen über der Karte (Umschalt+Ziehen oder Werkzeug „Figuren auswählen“). */
export class LassoLayer {
  readonly root = new Container();
  private box = new Graphics();
  private frame: { from: Point; to: Point; add: boolean } | null = null;

  constructor() {
    this.root.addChild(this.box);
    this.root.eventMode = 'none';
  }

  get active(): boolean {
    return this.frame !== null;
  }

  /** `add`: Auswahl erweitern statt ersetzen. */
  down(p: Point, add: boolean): void {
    this.frame = { from: { x: p.x, y: p.y }, to: { x: p.x, y: p.y }, add };
  }

  /** Rahmen nachziehen; false = kein Rahmen offen. */
  move(p: Point, zoom: number): boolean {
    if (!this.frame) return false;
    this.frame = { ...this.frame, to: { x: p.x, y: p.y } };
    const { from, to } = this.frame;
    this.box
      .clear()
      .rect(
        Math.min(from.x, to.x),
        Math.min(from.y, to.y),
        Math.abs(to.x - from.x),
        Math.abs(to.y - from.y),
      )
      .fill({ color: COLOR, alpha: 0.12 })
      .stroke({ width: 1.5 / zoom, color: COLOR });
    return true;
  }

  /** Rahmen schließen: `hits` liefert, was mit der Mitte darin liegt (null = kein Rahmen offen). */
  close(zoom: number): { hits: (items: readonly Item[]) => string[]; add: boolean } | null {
    const f = this.frame;
    this.cancel();
    if (!f) return null;
    const long = Math.max(Math.abs(f.to.x - f.from.x), Math.abs(f.to.y - f.from.y)) * zoom;
    const hits = (items: readonly Item[]) =>
      long < MIN_FRAME_PX ? [] : insideFrame(items, f.from, f.to).map((x) => x.id);
    return { hits, add: f.add };
  }

  /** Rahmen schließen: getroffene Figuren (null = kein Rahmen offen). */
  up(zoom: number, tokens: readonly Item[]): { ids: string[]; add: boolean } | null {
    const closed = this.close(zoom);
    return closed && { ids: closed.hits(tokens), add: closed.add };
  }

  cancel(): void {
    this.frame = null;
    this.box.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
