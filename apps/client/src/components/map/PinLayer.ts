import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import type { Pin, PinIcon } from '@vtt/shared';

/** Farbe und Zeichen je Symbol (dezent, passend zum dunklen Tisch). */
export const PIN_STYLE: Record<PinIcon, { color: number; glyph: string }> = {
  info: { color: 0x4a90c2, glyph: 'i' },
  alert: { color: 0xc0392b, glyph: '!' },
  secret: { color: 0x8b6cd8, glyph: '?' },
  star: { color: 0xd4a640, glyph: '★' },
  door: { color: 0x8a6b45, glyph: '⌂' },
  treasure: { color: 0x3f9b6b, glyph: '◆' },
};
/** Ab dieser Strecke (Kartenpixel) ist ein Klick ein Verschieben (SL). */
const DRAG_MIN = 4;

interface Handlers {
  open(id: string): void;
  move(id: string, x: number, y: number): void;
}

/**
 * Kartennotizen als Stecknadeln: Klick öffnet den Text, die SL kann sie verschieben.
 * Verborgene (nur SL) blasser. Liegt über dem Nebel, damit Spieler aufgedeckte immer sehen.
 */
export class PinLayer {
  readonly root = new Container();
  private key = '';
  private drag: { pin: Pin; view: Container; dx: number; dy: number; moved: boolean } | null = null;

  constructor(private handlers: Handlers) {
    this.root.eventMode = 'passive';
  }

  /** Klicks durchlassen (z. B. beim Nebelzeichnen). */
  setInteractive(on: boolean): void {
    this.root.eventMode = on ? 'passive' : 'none';
  }

  sync(pins: readonly Pin[], isGm: boolean, openId: string | null, gridSize: number): void {
    if (this.drag) return;
    const key = `${isGm}|${openId}|${gridSize}|${pins
      .map((p) => `${p.id}:${p.x}:${p.y}:${p.icon}:${p.visible}:${p.title}`)
      .join(';')}`;
    if (key === this.key) return;
    this.key = key;
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    const r = Math.max(9, gridSize * 0.22);
    for (const p of pins) this.root.addChild(this.view(p, isGm, p.id === openId, r));
  }

  private view(p: Pin, isGm: boolean, open: boolean, r: number): Container {
    const { color, glyph } = PIN_STYLE[p.icon];
    const c = new Container();
    c.x = p.x;
    c.y = p.y;
    c.alpha = isGm && !p.visible ? 0.55 : 1;
    c.eventMode = 'static';
    c.cursor = 'pointer';
    const head = -r * 1.7;
    const g = new Graphics()
      .ellipse(0, 0, r * 0.45, r * 0.18)
      .fill({ color: 0x000000, alpha: 0.35 })
      .moveTo(-r * 0.55, head + r * 0.8)
      .lineTo(0, 0)
      .lineTo(r * 0.55, head + r * 0.8)
      .closePath()
      .fill(color)
      .circle(0, head, r)
      .fill(color)
      .stroke({ color: open ? 0xf3d27a : 0x1a140d, width: open ? 3 : 1.5 });
    const mark = new Text({
      text: glyph,
      style: {
        fontFamily: 'Inter Variable, sans-serif',
        fontSize: r * 1.2,
        fontWeight: '700',
        fill: 0xffffff,
      },
    });
    mark.anchor.set(0.5);
    mark.y = head;
    c.addChild(g, mark);
    if (p.title) {
      const label = new Text({
        text: p.title,
        style: {
          fontFamily: 'Inter Variable, sans-serif',
          fontSize: Math.max(11, r * 0.9),
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
        },
      });
      label.anchor.set(0, 0.5);
      label.x = r + 4;
      label.y = head;
      label.alpha = 0.9;
      c.addChild(label);
    }
    c.on('pointerdown', (e) => this.down(e, p, c, isGm));
    return c;
  }

  private down(e: FederatedPointerEvent, p: Pin, view: Container, isGm: boolean): void {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (this.drag) return;
    if (!isGm) {
      this.handlers.open(p.id);
      return;
    }
    const at = this.root.toLocal(e.global);
    this.drag = { pin: p, view, dx: p.x - at.x, dy: p.y - at.y, moved: false };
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
    if (!d.moved && Math.hypot(x - d.pin.x, y - d.pin.y) < DRAG_MIN) return;
    d.moved = true;
    d.view.position.set(x, y);
  };

  private onUp = (): void => {
    const d = this.endDrag();
    if (!d) return;
    if (d.moved) this.handlers.move(d.pin.id, d.view.x, d.view.y);
    else this.handlers.open(d.pin.id);
  };

  /** Abgebrochen (Touch-Geste, Browser): zurück an die alte Stelle. */
  private onCancel = (): void => {
    const d = this.endDrag();
    d?.view.position.set(d.pin.x, d.pin.y);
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
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
