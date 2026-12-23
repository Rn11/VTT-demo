/**
 * Gesprochenes auf der Karte: Zu einer Chatzeile mit Sprecher meldet der Server, über welchen Figuren
 * die Sprechblase steht. Flüchtig (nicht gespeichert); Text und Name stehen in der Nachricht, die
 * der Empfänger ohnehin schon gefiltert bekommen hat.
 */
export interface Speech {
  messageId: string;
  /** Sprechende Figuren, die der Empfänger sieht (höchstens eine je Szene). */
  tokenIds: string[];
  /** Groß mit Porträt unten im Bild statt als Sprechblase (nur Spielleitung). */
  big: boolean;
  /** Porträt für die große Anzeige; `null` = keins oder dem Empfänger nicht bekannt. */
  image: string | null;
}

/** Vorsilbe aus „Name, Beruf. Auffällig: …“ als Name eines ausgewürfelten NSC. */
export const npcNameFrom = (text: string): string =>
  text
    .split(/[,.:;]/, 1)[0]!
    .trim()
    .slice(0, 120);
