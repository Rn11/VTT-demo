import { create } from 'zustand';

/** Chrome/Edge/Samsung: Angebot zum Installieren, das die Seite selbst auslösen darf. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export const useInstall = create<{ offer: InstallPromptEvent | null }>(() => ({ offer: null }));

// Kommt einmal kurz nach dem Laden, deshalb schon beim Programmstart zuhören (siehe main.tsx).
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  useInstall.setState({ offer: e as InstallPromptEvent });
});
window.addEventListener('appinstalled', () => useInstall.setState({ offer: null }));

/** Der Browser erlaubt je Angebot nur eine Nachfrage. */
export async function askInstall(): Promise<void> {
  const { offer } = useInstall.getState();
  useInstall.setState({ offer: null });
  await offer?.prompt();
}

/** Läuft als App vom Startbildschirm (ohne Adresszeile)? */
export const isStandalone = (): boolean =>
  window.matchMedia?.('(display-mode: standalone)').matches === true ||
  (navigator as { standalone?: boolean }).standalone === true;

/** iPhone/iPad: Nur dort gibt es `navigator.standalone`; installiert wird über „Teilen“. */
export const isIos = (): boolean => 'standalone' in navigator;

export const isTouch = (): boolean => window.matchMedia?.('(pointer: coarse)').matches === true;
