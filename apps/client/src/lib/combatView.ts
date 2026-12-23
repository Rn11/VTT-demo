import { deviceSwitch } from './deviceSetting';

const isNarrow = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches;

/** Feld „… ist am Zug“ eingeklappt? Am Handy von Anfang an, sonst verdeckt es fast die ganze Karte. */
export const useTurnBoxFolded = deviceSwitch('vtt.turnBoxFolded', isNarrow);

/** Zugleiste auf Runde, Figur am Zug und Weiter-Knopf verkürzt? (Am Handy ist sie immer schmal.) */
export const useTurnBarFolded = deviceSwitch('vtt.turnBarFolded', () => false);

/** Auf flachen Bildschirmen (Laptop) braucht anderes den Platz der freien Würfeleingabe. */
const LOW_SCREEN = '(min-width: 901px) and (max-height: 820px)';
export const hasRoomForRollForm = (): boolean => !window.matchMedia(LOW_SCREEN).matches;
