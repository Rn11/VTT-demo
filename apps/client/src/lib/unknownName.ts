import { UNKNOWN_NAME } from '@vtt/shared';
import { t } from '../i18n';

/**
 * Antwort des Servers lesen: Namen, die Spieler nicht kennen, kommen als Platzhalter an und heißen
 * hier „Unbekannt“ (eine Stelle für Karte, Kampfleiste, Protokoll und Fehlermeldungen).
 */
export const parseServer = (json: string): unknown =>
  JSON.parse(json.replaceAll(UNKNOWN_NAME, t('unknownName')));
