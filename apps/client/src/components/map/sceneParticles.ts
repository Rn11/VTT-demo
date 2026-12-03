/* Schwebeteilchen einer Szene als reine Funktionen der Zeit (kein Zustand, testbar). */

import type { SceneParticles } from '@vtt/shared';
import { hash01 } from './weather';

export { SCENE_PARTICLES, type SceneParticles } from '@vtt/shared';

export interface Mote {
  x: number;
  y: number;
  /** Radius des Lichtpunkts in Pixeln. */
  size: number;
  alpha: number;
  color: number;
  /** Leuchtet (additiv mit Hof) statt matt. */
  glow: boolean;
}

/**
 * Bildschirmfläche pro Teilchen und Obergrenze (Handys bekommen so automatisch weniger).
 * Bewusst spärlich: Stimmung im Hintergrund, kein Gestöber über der Karte.
 */
const DENSITY: Record<SceneParticles, { per: number; max: number }> = {
  none: { per: 0, max: 0 },
  fireflies: { per: 110000, max: 12 },
  dust: { per: 45000, max: 26 },
  ash: { per: 45000, max: 26 },
};
/** Mindestens so viele Teilchen, damit kleine Fenster nicht leer wirken. */
const MIN_MOTES = 3;
/** Jedes n-te Ascheteilchen ist Glut. */
const EMBER_EVERY = 8;

/** Rand, damit Teilchen weich hinein- und hinauswandern. */
const PAD = 40;

const wrap = (v: number, size: number) => ((v % size) + size) % size;
const around = (v: number, size: number) => wrap(v + PAD, size + 2 * PAD) - PAD;

export function moteCount(kind: SceneParticles, width: number, height: number): number {
  const d = DENSITY[kind];
  if (!d.per) return 0;
  return Math.min(d.max, Math.max(MIN_MOTES, Math.round((width * height) / d.per)));
}

/**
 * Teilchen i zur Zeit t (Sekunden) auf w × h. `ox`/`oy` = Kartenverschiebung in Pixeln:
 * nahe Teilchen ziehen stärker mit (Tiefenwirkung beim Schieben der Karte).
 */
export function moteAt(
  kind: SceneParticles,
  i: number,
  t: number,
  w: number,
  h: number,
  ox = 0,
  oy = 0,
): Mote {
  const depth = hash01(i, 3);
  const par = 0.15 + depth * 0.45;
  const x0 = hash01(i, 1) * w + ox * par;
  const y0 = hash01(i, 2) * h + oy * par;
  const phase = hash01(i, 4) * Math.PI * 2;
  switch (kind) {
    case 'fireflies': {
      // Ziellos schwirren: zwei überlagerte langsame Kreisbahnen.
      const x = x0 + Math.sin(t * (0.23 + depth * 0.2) + phase) * 60 + Math.sin(t * 0.71 + i) * 14;
      const y = y0 + Math.cos(t * (0.19 + depth * 0.17) + phase) * 45 + Math.sin(t * 0.9 + i) * 10;
      // Aufglimmen und Verlöschen, jedes Tier im eigenen Takt.
      const blink = Math.max(0, Math.sin(t * (0.9 + hash01(i, 5) * 0.8) + phase));
      return {
        x: around(x, w),
        y: around(y, h),
        size: 2.4 + depth * 2.2,
        alpha: 0.05 + 0.6 * blink ** 3,
        color: 0xd6f56e,
        glow: true,
      };
    }
    case 'dust': {
      // Träge treibender Staub, der ab und zu Licht fängt.
      const x = x0 + t * (4 + depth * 6) + Math.sin(t * 0.3 + phase) * 18;
      const y = y0 + Math.sin(t * 0.21 + i) * 22 + t * (1 + depth * 2);
      const sparkle = Math.max(0, Math.sin(t * (0.5 + depth * 0.6) + phase)) ** 6;
      return {
        x: around(x, w),
        y: around(y, h),
        size: 1.2 + depth * 1.6,
        alpha: 0.15 + depth * 0.15 + sparkle * 0.35,
        color: 0xf4e7c6,
        glow: false,
      };
    }
    case 'ash': {
      // Jedes achte Teilchen ist Glut: steigt auf und flackert. Der Rest fällt als Asche.
      if (i % EMBER_EVERY === 0) {
        const x = x0 + Math.sin(t * 1.3 + phase) * 12 + t * 6;
        const y = y0 - t * (22 + depth * 26);
        const flicker = 0.55 + 0.45 * Math.sin(t * (7 + depth * 5) + phase);
        return {
          x: around(x, w),
          y: around(y, h),
          size: 1.6 + depth * 1.6,
          alpha: 0.25 + 0.4 * flicker,
          color: 0xffa040,
          glow: true,
        };
      }
      const x = x0 + Math.sin(t * (0.7 + depth) + phase) * (10 + depth * 12) + t * 5;
      const y = y0 + t * (10 + depth * 18);
      return {
        x: around(x, w),
        y: around(y, h),
        size: 1.6 + depth * 2,
        alpha: 0.3 + depth * 0.2,
        color: 0xddd6cc,
        glow: false,
      };
    }
    default:
      return { x: 0, y: 0, size: 0, alpha: 0, color: 0, glow: false };
  }
}
