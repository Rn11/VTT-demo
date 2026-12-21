/* Weiches Überblenden von Ton und Wetter (reine Logik, ohne DOM, testbar). */

/** Dauer, in der ein Titel den anderen ablöst. */
export const AUDIO_FADE_MS = 2000;
/** Dauer je Halbblende beim Wetterwechsel (altes aus, neues ein). */
export const WEATHER_FADE_MS = 700;

/** Lautstärke-Anteil einer Blende von `from` nach `to`, begonnen bei `start`. */
export interface Fade {
  from: number;
  to: number;
  start: number;
}

export function fadeValue(f: Fade, now: number, ms = AUDIO_FADE_MS): number {
  const k = Math.min(1, Math.max(0, (now - f.start) / ms));
  return f.from + (f.to - f.from) * k;
}

export const fadeDone = (f: Fade, now: number, ms = AUDIO_FADE_MS): boolean => now - f.start >= ms;

/** Wechselt eine Darstellung (z. B. Wetter): altes blendet aus, dann blendet neues ein. */
export class SwapFade<T> {
  alpha = 0;
  private last: number | null = null;

  constructor(
    public shown: T,
    private readonly none: T,
  ) {}

  /** Nächster Schritt; `instant` (weniger Bewegung) springt sofort zum Ziel. */
  step(wanted: T, now: number, instant: boolean): void {
    const dt = this.last === null ? 0 : Math.max(0, now - this.last);
    this.last = now;
    if (instant || this.shown === this.none) {
      const changed = this.shown !== wanted;
      this.shown = wanted;
      this.alpha = instant ? 1 : changed ? 0 : this.alpha;
      return;
    }
    const step = dt / WEATHER_FADE_MS;
    if (this.shown === wanted) {
      this.alpha = Math.min(1, this.alpha + step);
      return;
    }
    this.alpha = Math.max(0, this.alpha - step);
    if (this.alpha === 0) this.shown = wanted;
  }
}
