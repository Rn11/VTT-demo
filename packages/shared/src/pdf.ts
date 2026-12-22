/**
 * PDF-Handouts: Wie bei animierten Bildern steckt die Art in der Datei-ID (`…~pdf`), weil Spieler
 * die Dateiliste nie bekommen und am Handout trotzdem den Betrachter brauchen.
 */
const PDF_SUFFIX = '~pdf';
export const PDF_MIME = 'application/pdf';
/** Höchste Seitenzahl, die sich auf der Bühne zeigen lässt. */
export const PDF_MAX_PAGES = 2000;

export const withPdf = (id: string): string => `${id}${PDF_SUFFIX}`;
export const isPdfAsset = (assetId: string): boolean => assetId.endsWith(PDF_SUFFIX);
