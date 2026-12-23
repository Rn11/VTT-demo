import { heightInUnits } from './height';
import { isFlying } from './lighting';
import { floorBelow, openingsOf, transferDown } from './openings';
import { metersPerCell } from './range';
import { inRegion, type Region } from './regions';
import { magicActive } from './magic';
import type { Condition, Scene, SheetItem, Token } from './types';

/**
 * Sturz durch eine Öffnung im Boden: 1W6 Wuchtschaden je volle 3 m, höchstens 20W6, danach
 * liegend. Darunter bleibt es bei der Landung. Verborgene Öffnungen sind geschlossen (Falltür).
 */

const METERS_PER_DIE = 3;
const FALL_DICE_MAX = 20;
/** Rundung von Fuß in Meter und krumme Raster dürfen keinen Würfel kosten. */
const EPS = 0.01;

/** Schadenswürfel eines Sturzes; null = zu niedrig für Schaden. */
export function fallDamage(meters: number): string | null {
  const dice = Math.min(FALL_DICE_MAX, Math.floor(meters / METERS_PER_DIE + EPS));
  return dice > 0 ? `${dice}d6` : null;
}

/** Voreinstellung neuer Öffnungen: ein Würfel Schaden, in ganzen Feldern. */
export const defaultFall = (scene: Pick<Scene, 'gridDistance' | 'gridUnit'>): number =>
  Math.max(1, Math.round(METERS_PER_DIE / metersPerCell(scene)));

/** Mit diesen Zuständen hält sich niemand aus eigener Kraft in der Luft. */
const GROUNDING: readonly Condition[] = [
  'prone',
  'restrained',
  'paralyzed',
  'stunned',
  'unconscious',
  'dead',
];

/** Kann das Wesen schweben? Steht im Bogen bei den Bewegungsarten („Fliegen 15 m (schwebt)“). */
export const canHover = (values: Readonly<Record<string, unknown>> | undefined): boolean =>
  /\((?:schwebt|hover)\)/i.test(String(values?.['skills'] ?? ''));

/** Fliegt die Figur und hält sich dabei oben? Wer schwebt, stürzt erst tot oder bei 0 TP. */
export function staysAloft(t: Pick<Token, 'conditions' | 'hp'>, hover: boolean): boolean {
  if (!t.conditions.includes('flying') || t.hp === 0) return false;
  return !t.conditions.some((c) => (hover ? c === 'dead' : GROUNDING.includes(c)));
}

/** Ring des Federfalls, eingestimmt: kein Sturzschaden. */
export const wearsFeatherFall = (items: readonly SheetItem[] | undefined): boolean =>
  !!items?.some(
    (it) =>
      magicActive(it) && /^(ring des federfalls|ring of feather falling)$/i.test(it.name.trim()),
  );

type Point = { x: number; y: number };

/** Offene Öffnung an dieser Stelle, durch die man fällt. */
export const pitAt = (scene: Pick<Scene, 'regions'>, p: Point): Region | undefined =>
  openingsOf(scene, false).find((r) => r.fall !== undefined && inRegion(r, p.x, p.y));

/** Offene Grube an dieser Stelle, unter der kein Stockwerk liegt: Man schlägt auf ihrem Grund auf. */
export const closedPitAt = (
  scenes: readonly Scene[],
  scene: Scene,
  p: Point,
): Region | undefined => {
  const pit = pitAt(scene, p);
  return pit && !floorBelow(scenes, scene) ? pit : undefined;
};

/** Landeplatz: nicht gleich in der nächsten Öffnung. */
export const allowedLanding =
  (scene: Pick<Scene, 'regions'>, reachable: (p: Point) => boolean) =>
  (p: Point): boolean =>
    reachable(p) && !pitAt(scene, p);

export interface Fall extends Point {
  /** Stockwerk, auf dem die Figur landet. */
  scene: Scene;
  meters: number;
  /** Fallhöhe in der Einheit der oberen Szene. */
  height: number;
}

/**
 * Wohin fällt die Figur an ihrer jetzigen Stelle? Liegen Öffnungen übereinander, geht es weiter
 * hinab und die Höhen zählen zusammen. null = sie fliegt, steht fest oder darunter ist nichts.
 */
export function fallFrom(
  scenes: readonly Scene[],
  scene: Scene,
  t: Pick<Token, 'x' | 'y' | 'conditions' | 'elevation'>,
): Fall | null {
  if (isFlying(t)) return null;
  let at = { x: t.x, y: t.y, scene, meters: 0 };
  for (;;) {
    const pit = pitAt(at.scene, at);
    const below = pit && floorBelow(scenes, at.scene);
    if (!below) break;
    const k = transferDown(at.scene, below);
    const depth = pit.fall ?? 0;
    at = {
      x: Math.min(Math.max(Math.round(at.x * k.scale + k.x), 0), below.mapWidth),
      y: Math.min(Math.max(Math.round(at.y * k.scale + k.y), 0), below.mapHeight),
      scene: below,
      meters: at.meters + depth * metersPerCell(at.scene),
    };
  }
  if (at.scene.id === scene.id) return null;
  return { ...at, height: heightInUnits(at.meters / metersPerCell(scene), scene) };
}
