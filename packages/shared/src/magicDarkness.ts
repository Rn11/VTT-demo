import { z } from 'zod';
import type { DarkZone, Scene } from './types';

/**
 * Magische Dunkelheit (z. B. Zauber „Dunkelheit“, D&D 5e): Kreis auf der Karte, in dem kein Licht
 * leuchtet. Dunkelsicht sieht nicht hinein und nicht hindurch; nur Blindsicht, Erschütterungssinn
 * (Ziele am Boden) und Wahre Sicht nehmen dort wahr. Lichtquellen in der Zone leuchten nicht.
 * An Konzentration gebunden, endet die Zone mit ihr (Server `concentration.ts`).
 */

/** Höchstzahl Zonen je Szene. */
export const DARK_ZONES_MAX = 50;
/** Höchstzahl eigener Zonen eines Spielers je Szene (sonst verdunkelt einer die ganze Karte). */
export const DARK_ZONES_PER_PLAYER = 3;
/** Kleinster und größter Radius (Kartenpixel). */
export const DARK_ZONE_MIN_R = 5;
export const DARK_ZONE_MAX_R = 5000;
/** Radius des Zaubers „Dunkelheit“: 4,5 m bzw. 15 ft = 3 Felder. */
export const DARKNESS_SPELL_CELLS = 3;

const COORD_MAX = 100_000;
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const id = z.string().min(1).max(64);

export const darkZoneMessages = [
  /** Zone setzen: SL überall, Spieler nur in der laufenden Szene. `as` bindet an Konzentration. */
  z.object({
    type: z.literal('darkzone.add'),
    sceneId: id,
    x: coord,
    y: coord,
    r: z.number().finite().min(DARK_ZONE_MIN_R).max(DARK_ZONE_MAX_R),
    as: id.nullable().optional(),
  }),
  /** Zone entfernen: SL jede, Spieler nur eigene. */
  z.object({ type: z.literal('darkzone.remove'), sceneId: id, id }),
] as const;

type ZoneScene = Partial<Pick<Scene, 'darkZones'>>;

const zonesOf = (scene: ZoneScene): readonly DarkZone[] => scene.darkZones ?? [];

/** Liegt der Punkt (mit Rand `pad`) in magischer Dunkelheit? */
export function inDarkZone(scene: ZoneScene, x: number, y: number, pad = 0): boolean {
  return zonesOf(scene).some((z) => Math.hypot(x - z.x, y - z.y) < z.r + pad);
}

/** Abstand Punkt–Strecke. */
function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + k * dx), py - (ay + k * dy));
}

/**
 * Trennt magische Dunkelheit zwei Punkte? Ja, wenn einer darin steht oder die Linie
 * zwischen ihnen hindurchführt.
 */
export function darkZoneBetween(
  scene: ZoneScene,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  return zonesOf(scene).some((z) => segmentDistance(z.x, z.y, ax, ay, bx, by) < z.r);
}

/** Zone für Spieler: Bindung an einen Wirker bleibt SL-Wissen (verrät sonst NSC-IDs). */
export const publicDarkZone = (z: DarkZone): DarkZone => ({ ...z, concentration: null });
