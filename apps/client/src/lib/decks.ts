import { DECK_CARD_MAX_LENGTH, MAX_DECK_CARDS } from '@vtt/shared';

/** Eigene Karten: eine pro Zeile, leere Zeilen weg, gekürzt auf die erlaubte Länge. */
export function parseCards(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().slice(0, DECK_CARD_MAX_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_DECK_CARDS);
}
