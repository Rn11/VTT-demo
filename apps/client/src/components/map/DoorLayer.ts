import { watching } from '../../lib/rights';
import { useGame } from '../../lib/store';
import { Container, Graphics, type FederatedPointerEvent } from 'pixi.js';
import type { Door, Scene } from '@vtt/shared';
import { send } from '../../lib/socket';
import { easeOut } from '../../lib/easing';

const CLOSED_COLOR = '#8a5a2b';
const OPEN_COLOR = '#d8c08a';
const HANDLE_RADIUS = 9;
/** Ein offener Türflügel steht so weit (Bogenmaß) vom Rahmen ab. */
const SWING = (Math.PI * 75) / 180;
/** Dauer des Auf- oder Zuschwingens (ms). */
const SWING_MS = 380;

interface DoorView {
  root: Container;
  leaf: Graphics;
  /** 0 = zu, 1 = offen (gezeigt). */
  shown: number;
  from: number;
  to: number;
  start: number;
  /** Grundwinkel des Rahmens (Angel bei x1/y1). */
  base: number;
}

/** Türen auf der Karte: schwingender Flügel plus Griff, Klick öffnet bzw. schließt (SL und Spieler). */
export class DoorLayer {
  readonly root = new Container();
  private views = new Map<string, DoorView>();
  private shownDoors: readonly Door[] | null = null;
  private key = '';
  private reduced = false;

  constructor() {
    this.root.eventMode = 'passive';
  }

  sync(scene: Scene, show: boolean, scale: number, reduced = false): void {
    this.root.visible = show;
    this.reduced = reduced;
    const r = Math.max(HANDLE_RADIUS, HANDLE_RADIUS / scale);
    const key = `${scene.id}|${show}|${r.toFixed(1)}`;
    if (key === this.key && scene.doors === this.shownDoors) return;
    const sameLayout = key === this.key;
    this.key = key;
    this.shownDoors = scene.doors;
    const prev = this.views;
    this.views = new Map();
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    if (!show) return;
    const now = performance.now();
    for (const d of scene.doors) {
      const old = sameLayout ? prev.get(d.id) : undefined;
      const view = this.door(scene.id, d, r, old?.shown ?? (d.open ? 1 : 0));
      const target = d.open ? 1 : 0;
      if (view.shown !== target) {
        view.from = view.shown;
        view.to = target;
        view.start = reduced ? now - SWING_MS : now;
      }
      this.views.set(d.id, view);
      this.root.addChild(view.root);
    }
    this.tick(now);
  }

  /** Schwingt Flügel weiter; true, solange sich noch einer bewegt. */
  tick(now: number): boolean {
    let busy = false;
    for (const v of this.views.values()) {
      if (v.shown === v.to) continue;
      const p = this.reduced ? 1 : Math.min(1, (now - v.start) / SWING_MS);
      v.shown = p >= 1 ? v.to : v.from + (v.to - v.from) * easeOut(p);
      v.leaf.rotation = v.base + SWING * v.shown;
      busy ||= p < 1;
    }
    return busy;
  }

  private door(sceneId: string, d: Door, r: number, shown: number): DoorView {
    const color = d.open ? OPEN_COLOR : CLOSED_COLOR;
    const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    const base = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
    const root = new Container();
    // Rahmen bleibt als dünne Linie sichtbar, damit man die Öffnung erkennt.
    const frame = new Graphics()
      .moveTo(d.x1, d.y1)
      .lineTo(d.x2, d.y2)
      .stroke({ width: r / 5, color: OPEN_COLOR, alpha: 0.35, cap: 'round' });
    // Flügel: an der Angel (x1/y1) drehbar.
    const leaf = new Graphics()
      .moveTo(0, 0)
      .lineTo(len, 0)
      .stroke({ width: r / 1.5, color, alpha: 0.95, cap: 'round' });
    leaf.position.set(d.x1, d.y1);
    leaf.rotation = base + SWING * shown;
    const mx = (d.x1 + d.x2) / 2;
    const my = (d.y1 + d.y2) / 2;
    const handle = new Graphics()
      .circle(mx, my, r)
      .fill({ color: '#1a140e', alpha: 0.85 })
      .stroke({ width: r / 4, color });
    if (!d.open) handle.rect(mx - r / 4, my - r / 2, r / 2, r).fill({ color });
    handle.eventMode = 'static';
    handle.cursor = 'pointer';
    handle.hitArea = { contains: (x: number, y: number) => Math.hypot(x - mx, y - my) <= r * 1.3 };
    handle.on('pointerdown', (e: FederatedPointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (watching(useGame.getState().me)) return;
      send({ type: 'door.toggle', sceneId, id: d.id, open: !d.open });
    });
    root.addChild(frame, leaf, handle);
    const target = d.open ? 1 : 0;
    return { root, leaf, shown, from: shown, to: target, start: 0, base };
  }

  destroy(): void {
    this.views.clear();
    this.root.destroy({ children: true });
  }
}
