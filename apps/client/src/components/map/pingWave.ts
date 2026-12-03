/* Ablauf eines Kartensignals als reine Funktion der Zeit (testbar, ohne Pixi). */

import { easeOut, easeOutBack } from '../../lib/easing';

/** Dauer eines Pings in Millisekunden. */
export const PING_MS = 2000;
/** Anzahl nachlaufender Wellenringe. */
const RINGS = 3;
/** Größter Radius einer Welle (Bildschirmpixel). */
const RING_MAX = 72;
/** Standbild bei „Weniger Bewegung“: fester Ring. */
const STILL_RING = 26;

export interface Circle {
  r: number;
  alpha: number;
}

export interface PingFrame {
  /** Kurze, gefüllte Druckwelle direkt nach dem Setzen. */
  shock: Circle;
  rings: Circle[];
  dot: Circle;
  /** Deckkraft des Namensschilds. */
  label: number;
}

/** Bild des Pings bei Fortschritt t (0..1); Radien in Bildschirmpixeln. */
export function pingFrame(t: number, reduced: boolean): PingFrame {
  const k = Math.min(1, Math.max(0, t));
  const fadeOut = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
  if (reduced) {
    return {
      shock: { r: 0, alpha: 0 },
      rings: [{ r: STILL_RING, alpha: 0.9 * fadeOut }],
      dot: { r: 5, alpha: fadeOut },
      label: fadeOut,
    };
  }
  const shockT = Math.min(1, k / 0.3);
  const rings: Circle[] = [];
  for (let i = 0; i < RINGS; i++) {
    // Ringe starten versetzt und laufen nur einmal (kein Springen zurück zur Mitte).
    const local = (k - i * 0.16) / 0.6;
    if (local <= 0 || local >= 1) continue;
    rings.push({ r: 6 + easeOut(local) * RING_MAX, alpha: (1 - local) ** 1.2 });
  }
  const pop = Math.min(1, k / 0.15);
  return {
    shock: { r: 4 + easeOut(shockT) * RING_MAX * 0.8, alpha: 0.45 * (1 - shockT) },
    rings,
    dot: { r: 5 * easeOutBack(pop), alpha: fadeOut },
    label: Math.min(1, k / 0.1) * fadeOut,
  };
}
