/* Aussehen und Ablauf der Zaubereffekte als reine Funktionen (testbar, ohne Pixi). */

import { pointInPolygon, type Circle } from '@vtt/shared';
import { easeOut } from '../../lib/easing';
import type { FxKind } from '../../lib/spellFx';

/** Dauer eines Zaubereffekts (ms). */
export const SPELL_FX_MS = 850;

type Motion = 'rise' | 'fall' | 'burst' | 'still';
type Mark = 'dot' | 'bubble' | 'shard' | 'plus' | 'streak' | 'bolt';

interface FxStyle {
  color: number;
  /** Heller Kern der Teilchen. */
  core: number;
  motion: Motion;
  mark: Mark;
  /** Teilchen je Figur; Flächen bekommen mehr. */
  count: number;
  /** Teilchengröße relativ zum Figurenradius. */
  size: number;
  /** Druckwellen, die nach außen laufen. */
  rings: number;
}

const style = (
  color: number,
  core: number,
  motion: Motion,
  mark: Mark,
  count: number,
  size: number,
  rings = 0,
): FxStyle => ({ color, core, motion, mark, count, size, rings });

export const FX_STYLES: Record<FxKind, FxStyle> = {
  fire: style(0xff7a1f, 0xffe08a, 'rise', 'dot', 12, 0.13),
  cold: style(0x7fd4ff, 0xf2fbff, 'burst', 'shard', 10, 0.2),
  lightning: style(0x8fb4ff, 0xffffff, 'still', 'bolt', 3, 0.08),
  acid: style(0xa6d92b, 0xecffb0, 'rise', 'bubble', 9, 0.11),
  poison: style(0x5fbf3f, 0xc9f5a8, 'rise', 'bubble', 9, 0.13),
  necrotic: style(0x7a4fa3, 0x2a1838, 'rise', 'dot', 9, 0.14),
  radiant: style(0xffdf7a, 0xffffff, 'fall', 'streak', 8, 0.26),
  force: style(0xb48cff, 0xf0e6ff, 'burst', 'dot', 9, 0.09, 1),
  psychic: style(0xff7ad9, 0xffe0f6, 'still', 'dot', 6, 0.08, 2),
  thunder: style(0xb9c7d9, 0xffffff, 'burst', 'dot', 5, 0.06, 3),
  heal: style(0x6dff8a, 0xe9ffee, 'rise', 'plus', 7, 0.15),
  plain: style(0xffffff, 0xffffff, 'rise', 'dot', 6, 0.08),
};

/** Höchstzahl Teilchen einer großen Fläche. */
export const AREA_PARTICLES_MAX = 60;
/** Versuche, einen Punkt im Umriss zu treffen (schmale Wände liegen weit im Umkreis). */
const PLACE_TRIES = 60;
/** Teilchen starten versetzt, höchstens um diesen Anteil der Dauer. */
const MAX_DELAY = 0.35;

/** Startpunkt relativ zur Mitte, Größe und Verzögerung eines Teilchens. */
export interface Seed {
  x: number;
  y: number;
  scale: number;
  delay: number;
}

/** Teilchenzahl: wächst mit dem Radius der Fläche, sinkt mit der Grafikqualität. */
export function particleCount(base: number, r: number, unit: number, quality: number): number {
  const wanted = Math.min(AREA_PARTICLES_MAX, base * Math.max(1, r / unit));
  return Math.max(1, Math.round(wanted * quality));
}

/** Teilchen gleichmäßig in Kreis bzw. Umriss streuen. */
export function scatter(c: Circle, count: number, rnd: () => number): Seed[] {
  const place = (): { x: number; y: number } | null => {
    for (let i = 0; i < PLACE_TRIES; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * c.r;
      const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
      if (!c.poly || pointInPolygon(c.poly, c.x + x, c.y + y)) return { x, y };
    }
    return null;
  };
  return Array.from({ length: count }, place).flatMap((p) =>
    p ? [{ ...p, scale: 0.7 + rnd() * 0.6, delay: rnd() * MAX_DELAY }] : [],
  );
}

export interface Particle {
  x: number;
  y: number;
  alpha: number;
  /** Größe 0..1 (Aufploppen und Schrumpfen). */
  grow: number;
}

/** Teilchen bei Fortschritt t (0..1); `unit` = Figurenradius. null = (noch) nicht zu sehen. */
export function particleFrame(s: Seed, motion: Motion, t: number, unit: number): Particle | null {
  const local = (t - s.delay) / (1 - MAX_DELAY);
  if (local <= 0 || local >= 1) return null;
  const alpha = Math.sin(local * Math.PI);
  const e = easeOut(local);
  const at = { x: s.x, y: s.y, alpha, grow: s.scale * (1 - 0.5 * local) };
  if (motion === 'rise') return { ...at, y: s.y - e * unit * 0.8 };
  if (motion === 'fall') return { ...at, y: s.y - (1 - e) * unit * 0.8 };
  if (motion === 'burst') {
    const d = Math.hypot(s.x, s.y) || 1;
    const out = (e * unit * 0.45) / d;
    return { ...at, x: s.x * (1 + out), y: s.y * (1 + out) };
  }
  return at;
}

/** Farbiger Schein: schnell da, weich weg. */
export function glowAlpha(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  return t < 0.15 ? t / 0.15 : ((1 - t) / 0.85) ** 1.5;
}

/** Druckwelle `i` von `n`: Radius als Anteil und Deckkraft; null = nicht unterwegs. */
export function ringFrame(i: number, n: number, t: number): { r: number; alpha: number } | null {
  const step = n > 1 ? 0.4 / (n - 1) : 0;
  const local = (t - i * step) / 0.6;
  if (local <= 0 || local >= 1) return null;
  return { r: 0.3 + 0.95 * easeOut(local), alpha: 1 - local };
}

/** Knicke eines Blitzes. */
const BOLT_STEPS = 5;

/** Gezackter Blitz von oben auf den Punkt [x, y, …]; Länge `len`. */
export function boltPath(x: number, y: number, len: number, rnd: () => number): number[] {
  return Array.from({ length: BOLT_STEPS + 1 }, (_, i) => {
    const k = i / BOLT_STEPS;
    // Spitze trifft genau, davor zackt der Blitz.
    const sway = i === BOLT_STEPS ? 0 : (rnd() - 0.5) * len * 0.45;
    return [x + sway, y - len * (1 - k)];
  }).flat();
}
