import { Container, Graphics, type FederatedPointerEvent } from 'pixi.js';
import type { Door, Scene } from '@vtt/shared';
import { send } from '../../lib/socket';

const CLOSED_COLOR = '#8a5a2b';
const OPEN_COLOR = '#d8c08a';
const HANDLE_RADIUS = 9;

/** Türen auf der Karte: Linie plus Griff, Klick öffnet bzw. schließt (SL und Spieler). */
export class DoorLayer {
  readonly root = new Container();
  private shown: readonly Door[] | null = null;
  private key = '';

  constructor() {
    this.root.eventMode = 'passive';
  }

  sync(scene: Scene, show: boolean, scale: number): void {
    this.root.visible = show;
    const r = Math.max(HANDLE_RADIUS, HANDLE_RADIUS / scale);
    const key = `${scene.id}|${show}|${r.toFixed(1)}`;
    if (key === this.key && scene.doors === this.shown) return;
    this.key = key;
    this.shown = scene.doors;
    for (const c of this.root.removeChildren()) c.destroy();
    if (!show) return;
    scene.doors.forEach((d, i) => this.root.addChild(this.door(scene.id, d, i, r)));
  }

  private door(sceneId: string, d: Door, index: number, r: number): Graphics {
    const color = d.open ? OPEN_COLOR : CLOSED_COLOR;
    const g = new Graphics()
      .moveTo(d.x1, d.y1)
      .lineTo(d.x2, d.y2)
      .stroke({ width: d.open ? r / 3 : r / 1.5, color, alpha: d.open ? 0.6 : 0.95, cap: 'round' });
    const mx = (d.x1 + d.x2) / 2;
    const my = (d.y1 + d.y2) / 2;
    g.circle(mx, my, r)
      .fill({ color: '#1a140e', alpha: 0.85 })
      .stroke({ width: r / 4, color });
    if (!d.open) g.rect(mx - r / 4, my - r / 2, r / 2, r).fill({ color });
    g.eventMode = 'static';
    g.cursor = 'pointer';
    g.hitArea = { contains: (x: number, y: number) => Math.hypot(x - mx, y - my) <= r * 1.3 };
    g.on('pointerdown', (e: FederatedPointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      send({ type: 'door.toggle', sceneId, index, open: !d.open });
    });
    return g;
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
