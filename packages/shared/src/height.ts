import { z } from 'zod';
import type { Scene } from './types';

/**
 * Figurenhöhe (Fliegen, Balkon, Grube) in Rasterfeldern über dem Boden der Karte, damit sie ohne
 * Umrechnung zu Größe, Licht und Sinnen passt. Angezeigt wird sie in der Einheit der Szene.
 * Reichweite und Nachbarschaft zählen den Höhenunterschied wie die Diagonale (der größere Wert
 * gilt), Licht und Sinne die gerade Strecke.
 */
export const HEIGHT_MIN = -100;
export const HEIGHT_MAX = 400;

export interface Elevated {
  elevation?: number;
}

export const heightOf = (t: Elevated): number => t.elevation ?? 0;

/** Höhe, in der eine Sichtlinie zwischen beiden Wände überwindet (die größere, siehe walls.ts). */
export const sightHeight = (a: Elevated, b: Elevated): number => Math.max(heightOf(a), heightOf(b));

/** Ab einem halben Feld über dem Boden lösen Bodenregionen (Falle, Gelände) nicht mehr aus. */
const AIRBORNE_MIN = 0.5;
export const isAirborne = (t: Elevated): boolean => heightOf(t) >= AIRBORNE_MIN;

/** Höhenunterschied in Feldern (nie negativ). */
export const heightGap = (a: Elevated, b: Elevated): number => Math.abs(heightOf(a) - heightOf(b));

/** Senkrechter Abstand wie `cellsBetween`: untere Figur so hoch wie breit, mindestens ein Feld. */
export function heightCells(
  a: Elevated & { size: number },
  b: Elevated & { size: number },
): number {
  const lower = heightOf(a) <= heightOf(b) ? a : b;
  return heightGap(a, b) - Math.max(1, lower.size) + 1;
}

/** Gerade Strecke (Kartenpixel) von Mitte zu Mitte samt Höhenunterschied. */
export function distance3d(
  a: Elevated & { x: number; y: number },
  b: Elevated & { x: number; y: number },
  gridSize: number,
): number {
  return Math.hypot(a.x - b.x, a.y - b.y, heightGap(a, b) * gridSize);
}

/** Kugel um eine Quelle, geschnitten in der Höhe eines Ziels: Radius des Kreises (0 = nicht erreicht). */
export function radiusAtHeight(r: number, gap: number, gridSize: number): number {
  const d = gap * gridSize;
  return d >= r ? 0 : Math.sqrt(r * r - d * d);
}

/** Höhe in Szeneneinheiten (z. B. 9 bei 6 Feldern à 1,5 m), auf eine Nachkommastelle. */
export function heightInUnits(cells: number, scene: Pick<Scene, 'gridDistance'>): number {
  return Math.round(cells * scene.gridDistance * 10) / 10;
}

export const heightMessages = [
  /** Höhe setzen (SL: jede Figur; Spieler: eigene, im Kampf zählt sie als Bewegung). */
  z.object({
    type: z.literal('token.elevate'),
    id: z.string().min(1).max(64),
    elevation: z.number().finite().min(HEIGHT_MIN).max(HEIGHT_MAX),
  }),
] as const;
