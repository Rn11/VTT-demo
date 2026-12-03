/* Wetter-Partikel als reine Funktionen der Zeit (kein Zustand, testbar). */

import type { Weather } from '@vtt/shared';

export { WEATHERS, type Weather } from '@vtt/shared';

export interface Particle {
  x: number;
  y: number;
  /** 0..1, z. B. für Größe/Deckkraft. */
  depth: number;
}

/** Wiederholbare Zufallszahl 0..1 für Index i und Kanal k. */
export function hash01(i: number, k: number): number {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const wrap = (v: number, size: number) => ((v % size) + size) % size;

/** Anzahl Partikel je Wetter und Bildschirmfläche (gedeckelt), `share` = Anteil je Grafikqualität. */
export function particleCount(weather: Weather, width: number, height: number, share = 1): number {
  const per = { none: 0, rain: 6000, snow: 14000, mist: 120000 }[weather];
  if (!per) return 0;
  const max = { none: 0, rain: 300, snow: 160, mist: 14 }[weather];
  return Math.max(4, Math.round(Math.min(max, (width * height) / per) * share));
}

/** Position von Partikel i zur Zeit t (Sekunden) auf einer Fläche w × h. */
export function particleAt(weather: Weather, i: number, t: number, w: number, h: number): Particle {
  const depth = hash01(i, 3);
  const x0 = hash01(i, 1) * w;
  const y0 = hash01(i, 2) * h;
  switch (weather) {
    case 'rain': {
      const speed = 700 + depth * 600;
      return { x: wrap(x0 - t * speed * 0.18, w), y: wrap(y0 + t * speed, h), depth };
    }
    case 'snow': {
      const speed = 25 + depth * 45;
      const sway = Math.sin(t * (0.6 + depth) + i) * (10 + depth * 14);
      return { x: wrap(x0 + sway + t * 8, w), y: wrap(y0 + t * speed, h), depth };
    }
    case 'mist': {
      const speed = 6 + depth * 10;
      return { x: wrap(x0 + t * speed, w + 400) - 200, y: y0 + Math.sin(t * 0.1 + i) * 20, depth };
    }
    default:
      return { x: 0, y: 0, depth };
  }
}
