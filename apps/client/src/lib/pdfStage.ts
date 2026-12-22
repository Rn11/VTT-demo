import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { t } from '../i18n';
import { assetUrl, uploadPdfPage } from './api';
import { useGame } from './store';

/*
 * PDF auf der Bühne: Der Browser der SL zeichnet die Seite und lädt sie als Bild hoch. Die Spieler
 * bekommen nur dieses Bild, nie die Datei.
 */

/** Zuletzt gezeigte PDF bleibt offen, damit Blättern schnell geht. */
let open: { assetId: string; doc: Promise<PDFDocumentProxy> } | null = null;
/** In dieser Sitzung hochgeladene Seiten (`Datei:Seite`). */
const uploaded = new Set<string>();

function document(assetId: string): Promise<PDFDocumentProxy> {
  if (open?.assetId === assetId) return open.doc;
  const before = open;
  const lib = import('./pdf');
  if (before)
    void Promise.all([lib, before.doc]).then(
      ([pdf, doc]) => pdf.closePdf(doc),
      () => undefined, // nie geöffnet: nichts zu schließen
    );
  const entry = { assetId, doc: lib.then((pdf) => pdf.openPdf(assetUrl(assetId))) };
  open = entry;
  // Fehlschlag nicht merken: Der nächste Versuch lädt neu.
  entry.doc.catch(() => {
    if (open === entry) open = null;
  });
  return entry.doc;
}

export const pdfPageCount = async (assetId: string): Promise<number> =>
  (await document(assetId)).numPages;

/** Sorgt dafür, dass das Bild dieser Seite auf dem Server liegt (Seite 1 kommt schon beim Hochladen). */
export async function ensurePdfPage(assetId: string, page: number): Promise<void> {
  const adventureId = useGame.getState().adventure?.id;
  const key = `${assetId}:${page}`;
  if (!adventureId || page === 1 || uploaded.has(key)) return;
  const doc = await document(assetId);
  if (page > doc.numPages) throw new Error(t('pdfNoPage', { pages: doc.numPages }));
  const { pageImage } = await import('./pdf');
  await uploadPdfPage(adventureId, assetId, page, await pageImage(doc, page));
  uploaded.add(key);
}
