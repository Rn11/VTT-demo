import { Graphics, type Container } from 'pixi.js';
import type { Pin, PinIcon } from '@vtt/shared';
import { MarkerLayer } from './MarkerLayer';
import { markerLabel, markerText } from './markerText';

/** Farbe und Zeichen je Symbol (dezent, passend zum dunklen Tisch). */
export const PIN_STYLE: Record<PinIcon, { color: number; glyph: string }> = {
  info: { color: 0x4a90c2, glyph: 'i' },
  alert: { color: 0xc0392b, glyph: '!' },
  secret: { color: 0x8b6cd8, glyph: '?' },
  star: { color: 0xd4a640, glyph: '★' },
  door: { color: 0x8a6b45, glyph: '⌂' },
  treasure: { color: 0x3f9b6b, glyph: '◆' },
};

/**
 * Kartennotizen als Stecknadeln: Klick öffnet den Text, die SL kann sie verschieben.
 * Verborgene (nur SL) blasser. Liegt über dem Nebel, damit Spieler aufgedeckte immer sehen.
 */
export class PinLayer extends MarkerLayer<Pin> {
  // Spitze am Ursprung, Kopf darüber.
  protected override readonly iconY = -1.35;

  protected look(p: Pin): string {
    return `${p.icon}:${p.visible}:${p.title}`;
  }

  protected paint(c: Container, p: Pin, isGm: boolean, open: boolean, r: number): void {
    const { color, glyph } = PIN_STYLE[p.icon];
    c.alpha = isGm && !p.visible ? 0.55 : 1;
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
    const mark = markerText(glyph, r * 1.2);
    mark.anchor.set(0.5);
    mark.y = head;
    c.addChild(g, mark);
    if (p.title) c.addChild(markerLabel(p.title, r, head));
  }
}
