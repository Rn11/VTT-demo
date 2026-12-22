import type { SessionAnswer } from '@vtt/shared';
import { t, type TextKey } from '../i18n';

/** Anzeige von Terminen und Antworten, gemeinsam für Sitzung und Abstimmung. */

export const ANSWER_TEXT: Record<SessionAnswer, TextKey> = {
  yes: 'sessionYes',
  maybe: 'sessionMaybe',
  no: 'sessionNo',
};
export const ANSWER_ICON: Record<SessionAnswer, string> = { yes: '✓', maybe: '?', no: '✗' };

export function whenText(at: number): string {
  return new Date(at).toLocaleString(t('timeLocale'), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
