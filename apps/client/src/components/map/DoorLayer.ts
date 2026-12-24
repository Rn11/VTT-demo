import { watching } from '../../lib/rights';
import { useGame } from '../../lib/store';
import { Container, Graphics, type FederatedPointerEvent } from 'pixi.js';
import type { Door, Scene } from '@vtt/shared';
import { clickDoor, useDoorTool } from '../../lib/doorTool';
import { easeOut } from '../../lib/easing';

const CLOSED_COLOR = '#8a5a2b';
const OPEN_COLOR = '#d8c08a';
const SECRET_COLOR = '#a678e0';
const WINDOW_COLOR = '#8fd0ea';
const LOCKED_COLOR = '#c8553d';
const SELECTED_COLOR = '#ffdd88';
const HANDLE_RADIUS = 9;
/** So viel größer als gezeichnet wird der Griff getroffen. */
export const DOOR_HIT = 1.3;
/** Radius des Griffs auf der Karte (am Bildschirm nie kleiner als `HANDLE_RADIUS`). */
export const doorRadius = (scale: number): number => Math.max(HANDLE_RADIUS, HANDLE_RADIUS / scale);
/** Ein offener Türflügel steht so weit (Bogenmaß) vom Rahmen ab. */
const SWING = (Math.PI * 75) / 180;
/** Dauer des Auf- oder Zuschwingens (ms). */
const SWING_MS = 380;

/** Was die Ansicht der Türen bestimmt (neben der Szene selbst). */
export interface DoorMode {
  scale: number;
  reduced: boolean;
  /** SL mit Tür-Werkzeug: Klick wählt aus, auch feste Fenster haben einen Griff. */
  editing: boolean;
  selectedId: string | null;
  /** Steht in der Tür (Mitte x, y) eine eigene Figur? Ziehen geht vor, sonst steckt sie fest. */
  taken(x: number, y: number): boolean;
}

function doorColor(d: Door): string {
  if (d.kind === 'window') return WINDOW_COLOR;
  if (d.kind === 'secret') return SECRET_COLOR;
  if (d.locked) return LOCKED_COLOR;
  return d.open ? OPEN_COLOR : CLOSED_COLOR;
}

/** Zeichen im Griff: Riegel (zu), Vorhängeschloss (verschlossen), Raute (geheim). */
function drawGlyph(g: Graphics, d: Door, x: number, y: number, r: number, color: string): void {
  if (d.kind === 'secret') {
    const s = r / 2;
    g.poly([x, y - s, x + s, y, x, y + s, x - s, y]).fill({ color });
  }
  if (d.locked) {
    const at = d.kind === 'secret' ? '#1a140e' : color;
    const w = d.kind === 'secret' ? r * 0.4 : r * 0.9;
    g.rect(x - w / 2, y - w * 0.1, w, w * 0.65).fill({ color: at });
    g.moveTo(x - w * 0.3, y - w * 0.1)
      .arc(x, y - w * 0.1, w * 0.3, Math.PI, 0)
      .stroke({ width: w / 6, color: at });
  } else if (!d.open && !d.kind) {
    g.rect(x - r / 4, y - r / 2, r / 2, r).fill({ color });
  }
}

interface DoorView {
  /** Tür, die hier gezeichnet ist (Inhalt als Text). */
  drawn: string;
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
  private taken: DoorMode['taken'] = () => false;

  /** `tap`: wann ein Druck auf den Griff gilt (Finger erst beim Loslassen, sonst ginge kein langes Drücken). */
  constructor(
    private tap: (e: FederatedPointerEvent, click: () => void) => void = (_e, click) => click(),
  ) {
    this.root.eventMode = 'passive';
  }

  sync(scene: Scene, { scale, reduced, editing, selectedId, taken }: DoorMode): void {
    this.taken = taken;
    this.reduced = reduced;
    const r = doorRadius(scale);
    const key = `${scene.id}|${editing}|${selectedId}|${r.toFixed(1)}`;
    if (key === this.key && scene.doors === this.shownDoors) return;
    const sameLayout = key === this.key;
    this.key = key;
    this.shownDoors = scene.doors;
    const prev = this.views;
    this.views = new Map();
    // Unveränderte Türen bleiben stehen: Pixi trifft neue Griffe erst nach dem nächsten Bild, ein
    // schneller Klick auf die Nachbartür ginge sonst verloren.
    const kept = (d: Door): DoorView | null => {
      const old = sameLayout ? prev.get(d.id) : undefined;
      return old?.drawn === JSON.stringify(d) ? old : null;
    };
    const keep = new Set(scene.doors.flatMap((d) => kept(d)?.root ?? []));
    for (const c of [...this.root.children]) if (!keep.has(c)) c.destroy({ children: true });
    const now = performance.now();
    for (const d of scene.doors) {
      const same = kept(d);
      if (same) {
        this.views.set(d.id, same);
        continue;
      }
      const old = sameLayout ? prev.get(d.id) : undefined;
      const view = this.door(scene.id, d, r, old?.shown ?? (d.open ? 1 : 0), {
        editing,
        selected: d.id === selectedId,
      });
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

  private door(
    sceneId: string,
    d: Door,
    r: number,
    shown: number,
    { editing, selected }: { editing: boolean; selected: boolean },
  ): DoorView {
    const color = doorColor(d);
    const isWindow = d.kind === 'window';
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
      .stroke({
        width: isWindow ? r / 3 : r / 1.5,
        color,
        alpha: d.broken ? 0.4 : 0.95,
        cap: 'round',
      });
    leaf.position.set(d.x1, d.y1);
    leaf.rotation = base + SWING * shown;
    // Sonst fängt Pixi Klicks hier ab: Die Figur darunter wäre nicht zu greifen.
    frame.eventMode = 'none';
    leaf.eventMode = 'none';
    root.addChild(frame, leaf);
    const target = d.open ? 1 : 0;
    const view = {
      drawn: JSON.stringify(d),
      root,
      leaf,
      shown,
      from: shown,
      to: target,
      start: 0,
      base,
    };
    // Feste Fenster lassen sich nicht bedienen: Griff nur zum Bearbeiten.
    if (isWindow && !editing && !d.opens && !d.open && !d.ways) return view;
    const mx = (d.x1 + d.x2) / 2;
    const my = (d.y1 + d.y2) / 2;
    const handle = new Graphics()
      .circle(mx, my, r)
      .fill({ color: '#1a140e', alpha: 0.85 })
      .stroke({ width: r / 4, color: selected ? SELECTED_COLOR : color });
    drawGlyph(handle, d, mx, my, r, color);
    handle.eventMode = 'static';
    handle.cursor = 'pointer';
    handle.hitArea = {
      contains: (x: number, y: number) =>
        Math.hypot(x - mx, y - my) <= r * DOOR_HIT && !this.taken(mx, my),
    };
    handle.on('pointerdown', (e: FederatedPointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (watching(useGame.getState().me)) return;
      if (editing) useDoorTool.getState().set({ selectedId: selected ? null : d.id });
      else this.tap(e, () => clickDoor(sceneId, d));
    });
    root.addChild(handle);
    return view;
  }

  destroy(): void {
    this.views.clear();
    this.root.destroy({ children: true });
  }
}
