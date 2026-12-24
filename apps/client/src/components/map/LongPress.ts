import type { Picks } from '../../lib/mapThings';

/** So lange liegt der Finger still, bis das Kartenmenü aufgeht (ms). */
export const LONG_PRESS_MS = 500;
/** Weiter bewegt (Bildschirmpixel) = Ziehen, kein Drücken. */
export const PRESS_SLOP_PX = 10;

const RIGHT_BUTTON = 2;

export interface MapPress {
  /** Gedrückte Stelle im Kartenfeld (Bildschirmpixel). */
  x: number;
  y: number;
  touch: boolean;
  tokenId: string | null;
  /** Auswahl vor dem Drücken (das Antippen selbst ändert sie schon). */
  selected: readonly string[];
  picks: Picks | null;
}

interface PointerInfo {
  pointerType: string;
  button: number;
  global: { x: number; y: number };
}

/** Erkennt langes Drücken (Finger, Stift) und Rechtsklick ohne Ziehen. */
export class LongPress {
  private press: MapPress | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private open: (press: MapPress) => void) {}

  down(
    e: PointerInfo,
    tokenId: string | null,
    selected: readonly string[],
    picks: Picks | null = null,
  ): void {
    this.cancel();
    const touch = e.pointerType !== 'mouse';
    // Linke Maustaste gedrückt halten bleibt Ziehen.
    if (e.button !== RIGHT_BUTTON && !(touch && e.button === 0)) return;
    this.press = { x: e.global.x, y: e.global.y, touch, tokenId, selected, picks };
    if (e.button === 0) this.timer = setTimeout(() => this.fire(), LONG_PRESS_MS);
  }

  move(p: { x: number; y: number }): void {
    const { press } = this;
    if (press && Math.hypot(p.x - press.x, p.y - press.y) > PRESS_SLOP_PX) this.cancel();
  }

  /** Losgelassen: Rechtsklick öffnet, ein kurzes Antippen nicht. */
  up(button: number): void {
    if (button === RIGHT_BUTTON) this.fire();
    else this.cancel();
  }

  cancel(): void {
    clearTimeout(this.timer);
    this.press = null;
  }

  private fire(): void {
    const { press } = this;
    this.cancel();
    if (press) this.open(press);
  }
}
