import { Text } from 'pixi.js';

const FONT = 'Inter Variable, sans-serif';

/** Fettes weißes Zeichen auf einer Marke. */
export const markerText = (text: string, fontSize: number): Text =>
  new Text({ text, style: { fontFamily: FONT, fontSize, fontWeight: '700', fill: 0xffffff } });

/** Name rechts neben einer Marke, mit dunklem Rand lesbar auf jeder Karte. */
export function markerLabel(text: string, r: number, y: number): Text {
  const label = new Text({
    text,
    style: {
      fontFamily: FONT,
      fontSize: Math.max(11, r * 0.9),
      fill: 0xffffff,
      stroke: { color: 0x000000, width: 3 },
    },
  });
  label.anchor.set(0, 0.5);
  label.position.set(r + 4, y);
  label.alpha = 0.9;
  return label;
}
