import type { Alert } from './alerts';
import { t } from '../i18n';
import { deviceSwitch } from './deviceSetting';

/*
 * Browser-Meldungen, solange der Tisch offen, aber nicht zu sehen ist. Kein Push-Dienst:
 * Ist der Tisch geschlossen oder hat das Handy ihn schlafen gelegt, kommt nichts.
 */

/** Pro Gerät: Browser-Meldungen gewünscht (zusätzlich zur Erlaubnis des Browsers). */
export const useNotify = deviceSwitch('vtt.notify', () => false);

const VIBRATION_MS = [120, 80, 120];
/** Android kennt `vibrate` und `renotify`, der DOM-Typ nicht. */
type PhoneOptions = NotificationOptions & { vibrate?: number[]; renotify?: boolean };

/** Nur über HTTPS (oder localhost) vorhanden. */
export const canNotify = (): boolean =>
  typeof Notification !== 'undefined' && 'serviceWorker' in navigator;

/** Browser können die Erlaubnis später von selbst zurücknehmen. */
export const isGranted = (): boolean => canNotify() && Notification.permission === 'granted';

/** Meldungen einschalten: Erlaubnis holen, Service Worker anmelden. `false` = vom Browser abgelehnt. */
export async function enableNotify(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register('/sw.js');
  useNotify.getState().set(true);
  return true;
}

/** `path` = Adresse des Tischs; beim Verlassen zeigt `location` schon woandershin. */
const tagPrefix = (path: string): string => `vtt:${path}:`;

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!canNotify()) return undefined;
  return navigator.serviceWorker.getRegistration('/');
}

export async function showAlert(alert: Alert, path: string, vibrate: boolean): Promise<void> {
  if (!useNotify.getState().on || !isGranted()) return;
  const reg = await registration();
  const options: PhoneOptions = {
    body: document.title,
    tag: tagPrefix(path) + alert.key,
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    data: { path },
    // Den Ton macht der Tisch selbst, wenn er darf.
    ...(vibrate ? { vibrate: VIBRATION_MS } : {}),
  };
  await reg?.showNotification(alert.text, options);
}

/** Erledigte Meldungen dieses Tischs wegräumen; `open` = Schlüssel, die stehen bleiben. */
export async function clearAlerts(open: ReadonlySet<string>, path: string): Promise<void> {
  const reg = await registration();
  if (!reg) return;
  const prefix = tagPrefix(path);
  for (const n of await reg.getNotifications())
    if (n.tag.startsWith(prefix) && !open.has(n.tag.slice(prefix.length))) n.close();
}

/** Kurztext, warum Meldungen nicht gehen; null = alles gut. */
export function notifyProblem(): string | null {
  if (!canNotify()) return window.isSecureContext ? t('appNotifyMissing') : t('appNeedsHttps');
  return Notification.permission === 'denied' ? t('appNotifyDenied') : null;
}
