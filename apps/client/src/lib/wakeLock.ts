import { deviceSwitch } from './deviceSetting';
import { isTouch } from './install';

/** Pro Gerät: Bildschirm bleibt an, solange der Tisch offen ist. Handy und Tablet: von Anfang an. */
export const useKeepAwake = deviceSwitch('vtt.keepAwake', isTouch);

/** Nur über HTTPS (oder localhost) vorhanden. */
export const canKeepAwake = (): boolean => 'wakeLock' in navigator;

/** Einmal beim Betreten des Spieltischs aufrufen; liefert das Aufräumen. */
export function startKeepAwake(): () => void {
  if (!canKeepAwake()) return () => undefined;
  let lock: WakeLockSentinel | null = null;
  let pending = false;
  let stopped = false;
  const wanted = () => !stopped && useKeepAwake.getState().on && !document.hidden;

  const sync = async (): Promise<void> => {
    if (!wanted()) {
      const old = lock;
      lock = null;
      await old?.release();
      return;
    }
    if (pending || (lock && !lock.released)) return;
    pending = true;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Energiesparmodus o. Ä.: nächster Versuch, wenn der Tisch wieder nach vorn kommt.
      return;
    } finally {
      pending = false;
    }
    // Inzwischen ausgeschaltet oder Tisch verlassen: gleich wieder freigeben.
    if (!wanted()) await sync();
  };

  const onChange = () => void sync();
  onChange();
  const unsub = useKeepAwake.subscribe(onChange);
  // Der Browser gibt die Sperre frei, sobald der Tisch verdeckt ist.
  document.addEventListener('visibilitychange', onChange);
  return () => {
    stopped = true;
    unsub();
    document.removeEventListener('visibilitychange', onChange);
    onChange();
  };
}
