import { t } from '../i18n';

/** Höchstlänge von Szenen- und Abenteuernamen (wie im Protokoll). */
export const NAME_MAX = 120;

/** Vorschlag für den Namen einer Kopie: „Taverne (Kopie)“, höchstens `NAME_MAX` Zeichen. */
export function copyName(name: string): string {
  const extra = t('copyOf', { name: '' }).length;
  return t('copyOf', { name: name.slice(0, NAME_MAX - extra) });
}
