import { localizeError } from '@vtt/shared';
import {
  getDocument,
  GlobalWorkerOptions,
  RenderingCancelledException,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { lang } from '../i18n';

/*
 * PDF-Betrachter (pdf.js, Apache-2.0). Nur per `import()` laden: gut 1,8 MB, die niemand ohne PDF
 * braucht. Es werden nur Zeichenflächen gefüllt: keine Skripte, Formulare oder Links aus der PDF.
 */
GlobalWorkerOptions.workerSrc = workerUrl;

/** Schriften und Bild-Dekoder legt `vite.config.ts` hier ab (kein fremder Server). */
const FILES = `${import.meta.env.BASE_URL}pdfjs/`;
/** Längste Kante eines Seitenbilds für Bühne und Vorschau (px). */
const PAGE_IMAGE_EDGE = 1800;
/** Größte Zeichenfläche (px), damit Tablets bei starker Vergrößerung nicht abstürzen. */
const MAX_CANVAS_PIXELS = 16_000_000;
const WEBP_QUALITY = 0.9;

const unreadable = () => new Error(localizeError({ code: 'pdfUnreadable' }, lang));
export const isCancelled = (e: unknown) => e instanceof RenderingCancelledException;

/** Öffnet eine PDF von einer Adresse oder aus einer Datei. Danach `close` aufrufen. */
export async function openPdf(source: string | Blob): Promise<PDFDocumentProxy> {
  const from =
    typeof source === 'string'
      ? { url: source }
      : { data: new Uint8Array(await source.arrayBuffer()) };
  const task = getDocument({
    ...from,
    standardFontDataUrl: `${FILES}standard_fonts/`,
    wasmUrl: `${FILES}wasm/`,
    // Überall gleiches Seitenbild, unabhängig von installierten Schriften.
    useSystemFonts: false,
    // Die CSP erlaubt kein WebAssembly; pdf.js bringt JS-Fassungen der Dekoder mit.
    useWasm: false,
  });
  try {
    return await task.promise;
  } catch {
    await task.destroy();
    throw unreadable();
  }
}

export const closePdf = (doc: PDFDocumentProxy): void => void doc.loadingTask.destroy();

/** Zeichnet eine Seite mit der gewünschten Breite (px); `abort` bricht ab (siehe `isCancelled`). */
export async function drawPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  fit: { width: number } | { edge: number },
  abort?: AbortSignal,
): Promise<void> {
  const page = await doc.getPage(pageNumber);
  if (abort?.aborted) return;
  const base = page.getViewport({ scale: 1 });
  const wanted =
    'width' in fit ? fit.width / base.width : fit.edge / Math.max(base.width, base.height);
  const scale = Math.min(wanted, Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport });
  const cancel = () => task.cancel();
  abort?.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
  } finally {
    abort?.removeEventListener('abort', cancel);
  }
}

export async function pageImage(doc: PDFDocumentProxy, page: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await drawPage(doc, page, canvas, { edge: PAGE_IMAGE_EDGE });
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY),
  );
  if (!blob) throw unreadable();
  return blob;
}

/** Seite 1 als Bild; der Server zeichnet keine PDFs. */
export async function pdfCover(file: Blob): Promise<Blob> {
  const doc = await openPdf(file);
  try {
    return await pageImage(doc, 1);
  } catch {
    throw unreadable();
  } finally {
    closePdf(doc);
  }
}
