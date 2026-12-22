import { create } from 'zustand';

/*
 * Grafikqualität pro Gerät. „Automatisch“ beginnt hoch und schaltet herunter, wenn die Karte
 * bei laufenden Effekten (Wetter, Licht, Auren) dauerhaft unter ~25 Bildern pro Sekunde bleibt.
 */

export const QUALITY_SETTINGS = ['auto', 'high', 'medium', 'low'] as const;
export type QualitySetting = (typeof QUALITY_SETTINGS)[number];
export type QualityLevel = Exclude<QualitySetting, 'auto'>;

export interface QualityParams {
  /** Mindestabstand zwischen zwei Bildern einer Daueranimation (ms). */
  ambientMs: number;
  /** Anteil der Wetter-Teilchen (1 = alle). */
  particles: number;
  /** Dunkelheit flackert mit (teuer: ganze Lichttextur neu hochladen). */
  flickerDark: boolean;
  /** Höchste Pixeldichte der Karte. */
  maxResolution: number;
  /** Größte Kantenlänge bewegter Karten/Figuren (px); 0 = nur Standbild. */
  animationEdge: number;
}

export const QUALITY: Record<QualityLevel, QualityParams> = {
  high: { ambientMs: 50, particles: 1, flickerDark: true, maxResolution: 2, animationEdge: 4096 },
  medium: {
    ambientMs: 100,
    particles: 0.6,
    flickerDark: false,
    maxResolution: 1.5,
    animationEdge: 2048,
  },
  low: { ambientMs: 200, particles: 0.35, flickerDark: false, maxResolution: 1, animationEdge: 0 },
};

const LOWER: Record<QualityLevel, QualityLevel> = { high: 'medium', medium: 'low', low: 'low' };

/** Langsamer als das (gemittelt) gilt als ruckelig: unter ~25 Bildern pro Sekunde. */
export const SLOW_FRAME_MS = 40;
/** So lange muss es ruckeln, bevor herabgestuft wird. */
export const SLOW_SUSTAIN_MS = 3000;
/** Längere Pausen sind Ausreißer (Tab im Hintergrund, Nachladen) und zählen nicht. */
export const OUTLIER_MS = 400;
/** Glättung der Bildabstände. */
const FRAME_EMA = 0.1;

export interface Watch {
  level: QualityLevel;
  /** Geglätteter Bildabstand (ms). */
  avgMs: number;
  /** Seit wann es ununterbrochen ruckelt (ms). */
  slowMs: number;
}

export const freshWatch = (level: QualityLevel = 'high'): Watch => ({
  level,
  avgMs: 1000 / 60,
  slowMs: 0,
});

/**
 * Ein Bild weiter: nur Bilder mit laufenden Effekten zählen. Ruckelt es länger als
 * SLOW_SUSTAIN_MS, eine Stufe herunter. Hoch geht es nur per Neuladen oder Einstellung,
 * sonst pendelt die Qualität (niedrig läuft flüssig → hoch → ruckelt → …).
 */
export function watchFrame(w: Watch, deltaMs: number, effects: boolean): Watch {
  if (!effects || deltaMs > OUTLIER_MS || deltaMs <= 0) return w.slowMs ? { ...w, slowMs: 0 } : w;
  const avgMs = w.avgMs + (deltaMs - w.avgMs) * FRAME_EMA;
  const slowMs = avgMs > SLOW_FRAME_MS ? w.slowMs + deltaMs : 0;
  if (slowMs < SLOW_SUSTAIN_MS || w.level === 'low') return { ...w, avgMs, slowMs };
  return freshWatch(LOWER[w.level]);
}

const KEY = 'vtt.quality';

function initialSetting(): QualitySetting {
  try {
    const v = localStorage.getItem(KEY);
    if ((QUALITY_SETTINGS as readonly string[]).includes(v ?? '')) return v as QualitySetting;
  } catch {
    /* Speicher gesperrt: automatisch */
  }
  return 'auto';
}

interface QualityStore {
  setting: QualitySetting;
  /** Tatsächlich verwendete Stufe. */
  level: QualityLevel;
  setSetting(s: QualitySetting): void;
}

export const useQuality = create<QualityStore>((set) => {
  const setting = initialSetting();
  return {
    setting,
    level: setting === 'auto' ? 'high' : setting,
    setSetting(s) {
      try {
        localStorage.setItem(KEY, s);
      } catch {
        /* gilt dann nur bis zum Neuladen */
      }
      watch = freshWatch();
      pausedUntil = 0;
      set({ setting: s, level: s === 'auto' ? 'high' : s });
    },
  };
});

let watch = freshWatch();
let pausedUntil = 0;

/** Während 3D-Würfel rollen, ist der Hauptthread ohnehin voll: Messung kurz aussetzen. */
export function pauseQualityWatch(ms: number): void {
  pausedUntil = Math.max(pausedUntil, performance.now() + ms);
}

/** Vom Karten-Ticker je Bild aufgerufen (nur bei „Automatisch“ wirksam). */
export function reportFrame(deltaMs: number, effects: boolean): void {
  const q = useQuality.getState();
  if (q.setting !== 'auto') return;
  const paused = performance.now() < pausedUntil;
  watch = watchFrame({ ...watch, level: q.level }, deltaMs, effects && !paused);
  if (watch.level !== q.level) useQuality.setState({ level: watch.level });
}

export const qualityParams = (): QualityParams => QUALITY[useQuality.getState().level];
