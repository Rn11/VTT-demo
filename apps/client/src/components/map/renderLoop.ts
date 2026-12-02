import { UPDATE_PRIORITY, type Application } from 'pixi.js';

/** So lange nach der letzten Aktivität wird mit voller Bildrate gezeichnet. */
const ACTIVE_MS = 800;
/** Im Leerlauf trotzdem gelegentlich zeichnen (z. B. nachgeladene Bilder). */
const IDLE_MS = 500;
/** Daueranimationen (Funken) laufen mit ~20 Bildern pro Sekunde. */
const AMBIENT_MS = 50;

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
  const wake = () => {
    activeUntil = performance.now() + ACTIVE_MS;
  };
  const tick = () => {
    const now = performance.now();
    const gap = now - lastRender;
    if (now < activeUntil || busy() || gap >= IDLE_MS || (ambient() && gap >= AMBIENT_MS)) {
      lastRender = now;
      app.render();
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
