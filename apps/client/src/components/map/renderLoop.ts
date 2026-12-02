import { UPDATE_PRIORITY, type Application } from 'pixi.js';

/** So lange nach der letzten Aktivität wird mit voller Bildrate gezeichnet. */
const ACTIVE_MS = 800;
/** Im Leerlauf trotzdem gelegentlich zeichnen (z. B. nachgeladene Bilder). */
const IDLE_MS = 500;
/** Daueranimationen (Funken, Auren) laufen mit bis zu ~20 Bildern pro Sekunde. */
const AMBIENT_MS = 50;
/** Langsamste Bildrate für Daueranimationen auf sehr schwachen Geräten (~1 B/s). */
const AMBIENT_MAX_MS = 1000;
/** Daueranimationen dürfen höchstens etwa 1/LOAD der Zeit mit Zeichnen verbringen. */
const AMBIENT_LOAD = 5;
/** Glättung der gemessenen Zeichendauer. */
const RENDER_EMA = 0.2;

/**
 * Abstand zwischen zwei Bildern einer Daueranimation: schnelle Geräte 50 ms, bei teurem
 * Zeichnen (Software-Rendering, alte Tablets) entsprechend seltener, damit nichts hängt.
 */
export function ambientInterval(avgRenderMs: number): number {
  const wanted = avgRenderMs * AMBIENT_LOAD;
  return Math.min(AMBIENT_MAX_MS, Math.max(AMBIENT_MS, Number.isFinite(wanted) ? wanted : 0));
}

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const;

/**
 * Zeichnen nach Bedarf: bei Aktivität mit voller Bildrate, im Leerlauf nur zweimal pro Sekunde.
 * Spart CPU/Akku (Software-Rendering, Tablets), ohne dass Animationen ruckeln.
 */
export function renderOnDemand(
  app: Application,
  host: HTMLElement,
  /** Läuft gerade eine Animation (z. B. Kartensignal)? */
  busy: () => boolean = () => false,
  /** Läuft eine dezente Daueranimation (niedrige Bildrate genügt)? */
  ambient: () => boolean = () => false,
): {
  wake: () => void;
  destroy: () => void;
} {
  let activeUntil = performance.now() + ACTIVE_MS;
  let lastRender = 0;
  let avgRender = 0;
  const wake = () => {
    activeUntil = performance.now() + ACTIVE_MS;
  };
  const tick = () => {
    const now = performance.now();
    const gap = now - lastRender;
    const ambientDue = ambient() && gap >= ambientInterval(avgRender);
    if (now < activeUntil || busy() || gap >= IDLE_MS || ambientDue) {
      lastRender = now;
      app.render();
      avgRender += (performance.now() - now - avgRender) * RENDER_EMA;
    }
  };
  app.ticker.remove(app.render, app);
  app.ticker.add(tick, null, UPDATE_PRIORITY.LOW);
  for (const e of ACTIVITY_EVENTS) host.addEventListener(e, wake, { passive: true });
  window.addEventListener('resize', wake);
  return {
    wake,
    destroy: () => {
      app.ticker.remove(tick);
      for (const e of ACTIVITY_EVENTS) host.removeEventListener(e, wake);
      window.removeEventListener('resize', wake);
    },
  };
}
