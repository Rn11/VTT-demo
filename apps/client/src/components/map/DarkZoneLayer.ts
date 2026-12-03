import { Container, Graphics } from 'pixi.js';
import type { DarkZone } from '@vtt/shared';

/** Deckkraft der Mitte: Spieler sehen fast nichts, die SL schaut hindurch. */
const PLAYER_ALPHA = 0.92;
const GM_ALPHA = 0.55;
/** Weicher Rand aus so vielen gestapelten Kreisen. */
const RINGS = 6;
/** Breite des weichen Randes relativ zum Radius. */
const EDGE = 0.18;
const COLOR = 0x05030a;
const RIM = 0x3a2a5c;

/**
 * Magische Dunkelheit auf der Karte: schwarze Scheibe mit weichem Rand und dezentem violetten
 * Saum, unter den Figuren. Wen der Server darin zeigt, den nimmt man mit besonderen Sinnen wahr.
 */
export class DarkZoneLayer {
  readonly root = new Container();
  private key = '';

  constructor() {
    this.root.eventMode = 'none';
  }

  sync(zones: readonly DarkZone[], isGm: boolean): void {
    const key = `${isGm}|${zones.map((z) => `${z.id}:${z.x}:${z.y}:${z.r}`).join(',')}`;
    if (key === this.key) return;
    this.key = key;
    for (const c of this.root.removeChildren()) c.destroy();
    // Je Ring so viel, dass die Mitte (alle Ringe übereinander) die Zieldeckkraft erreicht.
    const alpha = 1 - (1 - (isGm ? GM_ALPHA : PLAYER_ALPHA)) ** (1 / RINGS);
    for (const z of zones) {
      const g = new Graphics();
      for (let i = 0; i < RINGS; i++) {
        const r = z.r * (1 - (EDGE * i) / (RINGS - 1));
        g.circle(z.x, z.y, r).fill({ color: COLOR, alpha });
      }
      g.circle(z.x, z.y, z.r).stroke({ color: RIM, width: Math.max(1, z.r * 0.02), alpha: 0.45 });
      this.root.addChild(g);
    }
  }

  clear(): void {
    this.key = '';
    for (const c of this.root.removeChildren()) c.destroy();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
