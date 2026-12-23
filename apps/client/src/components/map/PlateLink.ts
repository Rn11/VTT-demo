import type { LeverTarget, Region, Scene } from '@vtt/shared';
import { leverTargetAt, togglePlateTarget } from '../../lib/levers';
import { useGame } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';

/** So weit (Bildschirmpixel) neben Tür oder Licht trifft das Antippen noch. */
const HIT_PX = 18;
/** Längere Zeigerwege (Bildschirmpixel) verschieben nur die Karte. */
const DRAG_MIN_PX = 4;

/** Werkzeug „Druckplatte verbinden“ (nur SL): Tür, Licht oder Region antippen; gilt beim Loslassen. */
export class PlateLink {
  private tap: { target: LeverTarget; at: Point } | null = null;

  private plate(scene: Scene): Region | undefined {
    const { selectedRegionId } = useGame.getState();
    return scene.regions.find((r) => r.id === selectedRegionId && r.effect === 'plate');
  }

  down(scene: Scene, p: Point, zoom: number, screen: Point): void {
    // Die Platte selbst darf ihr Ziel (Falltür darunter) nicht verdecken.
    const plate = this.plate(scene);
    const others = scene.regions.filter((r) => r.id !== plate?.id);
    const target = plate && leverTargetAt({ ...scene, regions: others }, p, HIT_PX / zoom);
    this.tap = target ? { target, at: { x: screen.x, y: screen.y } } : null;
  }

  move(screen: Point): void {
    const { tap } = this;
    if (tap && Math.hypot(screen.x - tap.at.x, screen.y - tap.at.y) > DRAG_MIN_PX) this.tap = null;
  }

  up(scene: Scene | null): void {
    const { tap } = this;
    this.tap = null;
    // Esc bei gedrückter Taste beendet das Werkzeug: Dann verbindet das Loslassen nichts mehr.
    if (useGame.getState().mapTool !== 'region-link') return;
    const plate = scene && this.plate(scene);
    if (tap && plate) togglePlateTarget(scene, plate, tap.target);
  }

  cancel(): void {
    this.tap = null;
  }
}
