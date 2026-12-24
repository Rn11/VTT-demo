import { Container, Graphics, Text } from 'pixi.js';
import type { Bubble } from '../../lib/speech';

const FADE_MS = 200;
const MAX_WIDTH_PX = 230;
const FONT_PX = 14;
const PAD_X = 10;
const PAD_Y = 7;
const TAIL_PX = 9;
/** Abstand zum Figurenrand und zum Bildrand (Bildschirmpixel). */
const GAP_PX = 4;
const EDGE_PX = 6;
const PAPER = 0xf4ead2;
const INK = 0x2a1f14;
const LINE = 0x8c6a2a;

export interface SpeechAnchor {
  /** Mitte der Figur und Radius, beides in Bildschirmpixeln. */
  x: number;
  y: number;
  r: number;
}

export interface Size {
  width: number;
  height: number;
}

/**
 * Lage der Blase: über der Figur, am oberen Rand darunter, seitlich ins Bild gerückt. Figuren
 * außerhalb des Bilds nehmen ihre Blase mit. `top`: Unterkante der Zugleiste.
 */
export function placeBubble(
  at: SpeechAnchor,
  box: Size,
  screen: Size,
  top = 0,
): { x: number; y: number; below: boolean } {
  const reach = at.r + GAP_PX + TAIL_PX;
  const inside = at.x >= 0 && at.x <= screen.width && at.y >= 0 && at.y <= screen.height;
  const below = inside && at.y - reach - box.height < top + EDGE_PX;
  const y = below ? at.y + reach : at.y - reach - box.height;
  const left = at.x - box.width / 2;
  const most = screen.width - EDGE_PX - box.width;
  const x = inside ? Math.max(EDGE_PX, Math.min(most, left)) : left;
  return { x, y, below };
}

interface BubbleView {
  bubble: Bubble;
  scale: number;
  root: Container;
  tail: Graphics;
  size: Size;
  born: number;
}

/** Sprechblasen in Bildschirmgröße: bleiben bei jedem Zoom lesbar und auf dem Tisch aufrecht. */
export class SpeechLayer {
  readonly root = new Container();
  private views = new Map<string, BubbleView>();

  constructor() {
    this.root.eventMode = 'none';
  }

  sync(bubbles: Readonly<Record<string, Bubble>>, textScale: number): void {
    for (const id of [...this.views.keys()]) if (!bubbles[id]) this.drop(id);
    for (const [id, bubble] of Object.entries(bubbles)) {
      const old = this.views.get(id);
      if (old?.bubble === bubble && old.scale === textScale) continue;
      if (bubble.until <= Date.now()) continue;
      this.drop(id);
      this.views.set(id, this.create(bubble, textScale));
    }
  }

  /** Nächstes Bild; `anchorOf` = null: Figur ist hier nicht zu sehen. True, solange geblendet wird. */
  tick(
    now: number,
    screen: Size,
    anchorOf: (tokenId: string) => SpeechAnchor | null,
    reduced: boolean,
    barBottom: () => number = () => 0,
  ): boolean {
    if (!this.views.size) return false;
    const top = barBottom();
    let busy = false;
    for (const [id, v] of this.views) {
      const left = v.bubble.until - Date.now();
      if (left <= 0) {
        this.drop(id);
        busy = true;
        continue;
      }
      const at = anchorOf(id);
      v.root.visible = at !== null;
      if (!at) continue;
      const { x, y, below } = placeBubble(at, v.size, screen, top);
      v.root.position.set(x, y);
      const tailX = Math.max(TAIL_PX * 2, Math.min(v.size.width - TAIL_PX * 2, at.x - x));
      v.tail.position.set(tailX, below ? 1 : v.size.height - 1);
      v.tail.scale.y = below ? -1 : 1;
      const alpha = reduced ? 1 : Math.min(1, (now - v.born) / FADE_MS, left / FADE_MS);
      v.root.alpha = Math.max(0, alpha);
      busy ||= alpha < 1;
    }
    return busy;
  }

  clear(): void {
    for (const id of [...this.views.keys()]) this.drop(id);
  }

  destroy(): void {
    this.views.clear();
    this.root.destroy({ children: true, context: true });
  }

  private drop(id: string): void {
    this.views.get(id)?.root.destroy({ children: true, context: true });
    this.views.delete(id);
  }

  private create(bubble: Bubble, scale: number): BubbleView {
    const label = new Text({
      text: bubble.text,
      style: {
        fontFamily: 'Inter Variable, sans-serif',
        fontSize: FONT_PX * scale,
        lineHeight: FONT_PX * scale * 1.3,
        fill: INK,
        wordWrap: true,
        wordWrapWidth: MAX_WIDTH_PX * scale,
        breakWords: true,
      },
      resolution: 2,
    });
    label.position.set(PAD_X, PAD_Y);
    const size = {
      width: Math.max(TAIL_PX * 4, Math.ceil(label.width) + PAD_X * 2),
      height: Math.ceil(label.height) + PAD_Y * 2,
    };
    const paper = new Graphics()
      .roundRect(0, 0, size.width, size.height, 10)
      .fill({ color: PAPER, alpha: 0.97 })
      .stroke({ width: 1.5, color: LINE });
    const tail = new Graphics()
      .moveTo(-TAIL_PX * 0.7, 0)
      .lineTo(0, TAIL_PX)
      .lineTo(TAIL_PX * 0.7, 0)
      .fill({ color: PAPER })
      .stroke({ width: 1.5, color: LINE });
    const root = new Container();
    root.addChild(paper, tail, label);
    this.root.addChild(root);
    return { bubble, scale, root, tail, size, born: performance.now() };
  }
}
