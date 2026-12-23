import { Container, type FederatedPointerEvent } from 'pixi.js';

/** Ab dieser Strecke (Kartenpixel) ist ein Klick ein Verschieben (SL). */
const DRAG_MIN = 4;
/** So weit um die Bildmitte (Vielfaches des Grundmaßes) gehört ein Klick dem Bild der Marke. */
const ICON_REACH = 1.6;

export interface Marker {
  id: string;
  x: number;
  y: number;
}

export interface MarkerHandlers {
  open(id: string): void;
  move(id: string, x: number, y: number): void;
  /** Steht an dieser Kartenstelle eine Figur? Sie geht der Beschriftung einer Marke vor. */
  covered?(x: number, y: number): boolean;
}

/**
 * Anklickbare Marken auf der Karte (Kartennotizen, Beute): Klick öffnet, die SL kann sie
 * verschieben. Liegt über dem Nebel, damit Spieler Freigegebenes immer sehen.
 */
export abstract class MarkerLayer<T extends Marker> {
  readonly root = new Container();
  private key = '';
  /** Höhe der Bildmitte über dem Ursprung (Vielfaches des Grundmaßes, nach oben negativ). */
  protected readonly iconY: number = 0;
  private readonly views = new Map<string, Container>();
  private drag: { item: T; view: Container; dx: number; dy: number; moved: boolean } | null = null;

  constructor(private handlers: MarkerHandlers) {
    this.root.eventMode = 'passive';
  }

  /** Alles, was das Aussehen bestimmt (gleich = nicht neu zeichnen). */
  protected abstract look(item: T): string;
  /** Bild der Marke um den Ursprung; `r` = Grundmaß aus der Feldgröße. */
  protected abstract paint(view: Container, item: T, isGm: boolean, open: boolean, r: number): void;

  /** Klicks durchlassen (z. B. beim Nebelzeichnen). */
  setInteractive(on: boolean): void {
    this.root.eventMode = on ? 'passive' : 'none';
  }

  sync(items: readonly T[], isGm: boolean, openId: string | null, gridSize: number): void {
    if (this.drag) return;
    const key = `${isGm}|${openId}|${gridSize}|${items
      .map((p) => `${p.id}:${p.x}:${p.y}:${this.look(p)}`)
      .join(';')}`;
    if (key === this.key) return;
    this.key = key;
    const keep = new Set(items.map((p) => p.id));
    for (const [id, view] of this.views) {
      if (keep.has(id)) continue;
      view.destroy({ children: true });
      this.views.delete(id);
    }
    const r = Math.max(9, gridSize * 0.22);
    for (const p of items) this.draw(p, isGm, p.id === openId, r);
  }

  /**
   * Vorhandene Marke neu bemalen statt ersetzen: Pixi kennt die Lage neuer Objekte erst nach dem
   * nächsten Bild, ein Klick bis dahin ginge daneben. Darum auch `hitArea` statt der neuen Teile.
   */
  private draw(p: T, isGm: boolean, open: boolean, r: number): void {
    const view = this.views.get(p.id) ?? new Container();
    this.views.set(p.id, view);
    for (const c of view.removeChildren()) c.destroy({ children: true });
    view.removeAllListeners();
    view.position.set(p.x, p.y);
    view.eventMode = 'static';
    view.cursor = 'pointer';
    this.paint(view, p, isGm, open, r);
    const bounds = view.getLocalBounds().rectangle.clone();
    view.hitArea = {
      contains: (x, y) =>
        bounds.contains(x, y) &&
        (Math.hypot(x, y - r * this.iconY) <= r * ICON_REACH ||
          !this.handlers.covered?.(view.x + x, view.y + y)),
    };
    view.on('pointerdown', (e) => this.down(e, p, view, isGm));
    // Reihenfolge der Daten = Reihenfolge der Ebenen.
    this.root.addChild(view);
  }

  private down(e: FederatedPointerEvent, p: T, view: Container, isGm: boolean): void {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (this.drag) return;
    if (!isGm) {
      this.handlers.open(p.id);
      return;
    }
    const at = this.root.toLocal(e.global);
    this.drag = { item: p, view, dx: p.x - at.x, dy: p.y - at.y, moved: false };
    view.on('globalpointermove', this.onMove);
    view.on('pointerup', this.onUp);
    view.on('pointerupoutside', this.onUp);
    view.on('pointercancel', this.onCancel);
  }

  private onMove = (e: FederatedPointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    const at = this.root.toLocal(e.global);
    const x = Math.round(at.x + d.dx);
    const y = Math.round(at.y + d.dy);
    if (!d.moved && Math.hypot(x - d.item.x, y - d.item.y) < DRAG_MIN) return;
    d.moved = true;
    d.view.position.set(x, y);
  };

  private onUp = (): void => {
    const d = this.endDrag();
    if (!d) return;
    if (d.moved) this.handlers.move(d.item.id, d.view.x, d.view.y);
    else this.handlers.open(d.item.id);
  };

  /** Abgebrochen (Touch-Geste, Browser): zurück an die alte Stelle. */
  private onCancel = (): void => {
    const d = this.endDrag();
    d?.view.position.set(d.item.x, d.item.y);
  };

  private endDrag() {
    const d = this.drag;
    if (!d) return null;
    this.drag = null;
    d.view.off('globalpointermove', this.onMove);
    d.view.off('pointerup', this.onUp);
    d.view.off('pointerupoutside', this.onUp);
    d.view.off('pointercancel', this.onCancel);
    // Nächster Abgleich zeichnet neu (Server-Stand oder zurück, falls abgelehnt).
    this.key = '';
    return d;
  }

  clear(): void {
    this.drag = null;
    this.key = '';
    for (const view of this.views.values()) view.destroy({ children: true });
    this.views.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
