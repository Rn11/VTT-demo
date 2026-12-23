import { create } from 'zustand';
import { deviceSwitch } from './deviceSetting';

/*
 * Lesbarkeit, je Gerät: Schriftgröße, hoher Kontrast, Muster zusätzlich zur Farbe.
 * CSS hängt an Klassen am Wurzelelement (styles.css), die Karte liest die Werte beim Zeichnen.
 */

export const TEXT_SCALES = { normal: 1, large: 1.15, huge: 1.3 } as const;
export type TextSize = keyof typeof TEXT_SCALES;
export const TEXT_SIZES = Object.keys(TEXT_SCALES) as TextSize[];

const SIZE_KEY = 'vtt.textSize';

/** Gespeicherte Wahl; Unbekanntes zählt als normal. */
export function parseTextSize(raw: string | null): TextSize {
  return TEXT_SIZES.find((s) => s === raw) ?? 'normal';
}

function initialSize(): TextSize {
  try {
    return parseTextSize(localStorage.getItem(SIZE_KEY));
  } catch {
    return 'normal'; // Speicher gesperrt
  }
}

export const useTextSize = create<{ size: TextSize; set(size: TextSize): void }>((set) => ({
  size: initialSize(),
  set(size) {
    try {
      localStorage.setItem(SIZE_KEY, size);
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    set({ size });
  },
}));

/** Ohne eigene Wahl folgt der Kontrast dem Betriebssystem. */
export const useContrast = deviceSwitch(
  'vtt.contrast',
  () => globalThis.matchMedia?.('(prefers-contrast: more)').matches === true,
);

export const usePatterns = deviceSwitch('vtt.patterns', () => false);

export const textScale = (): number => TEXT_SCALES[useTextSize.getState().size];

/** Bei jeder Änderung einer der drei Einstellungen aufrufen; liefert die Abmeldung. */
export function onReadabilityChange(fn: () => void): () => void {
  const offs = [useTextSize, useContrast, usePatterns].map((store) => store.subscribe(fn));
  return () => offs.forEach((off) => off());
}

function applyClasses(): void {
  const root = document.documentElement;
  root.style.setProperty('--text-scale', String(textScale()));
  root.classList.toggle('text-scaled', textScale() > 1);
  root.classList.toggle('high-contrast', useContrast.getState().on);
  root.classList.toggle('patterns', usePatterns.getState().on);
}

/** Einmal beim Start, vor dem ersten Bild. */
export function initReadability(): void {
  applyClasses();
  onReadabilityChange(applyClasses);
}
