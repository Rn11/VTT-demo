import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { assetUrl } from '../lib/api';
import { closePdf, drawPage, isCancelled, openPdf } from '../lib/pdf';
import { t } from '../i18n';

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

/** PDF seitenweise lesen: blättern (auch mit ←/→), vergrößern, laden. */
export default function PdfViewer({ assetId, title }: { assetId: string; title: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0);
  /** Nur diese Seite ist kaputt: Blättern und Laden bleiben möglich. */
  const [pageError, setPageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const url = assetUrl(assetId);
  const pages = doc?.numPages ?? 0;

  useEffect(() => {
    let current = true;
    let opened: PDFDocumentProxy | null = null;
    openPdf(url)
      .then((d) => {
        opened = d;
        if (current) setDoc(d);
        else closePdf(d);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
      if (opened) closePdf(opened);
    };
  }, [url]);

  useEffect(() => {
    if (!doc || !canvas.current || !frame.current) return;
    const abort = new AbortController();
    const width = frame.current.clientWidth * ZOOM_STEPS[zoom]! * window.devicePixelRatio;
    // Neue Fläche je Bild: pdf.js duldet keine zwei Zeichenvorgänge auf derselben.
    const next = window.document.createElement('canvas');
    drawPage(doc, page, next, { width }, abort.signal)
      .then(() => {
        const target = canvas.current;
        if (abort.signal.aborted || !target) return;
        setPageError(null);
        target.width = next.width;
        target.height = next.height;
        target.getContext('2d')?.drawImage(next, 0, 0);
        target.dataset.page = String(page);
        frame.current?.scrollTo({ top: 0 });
      })
      .catch((e: Error) => {
        if (!isCancelled(e) && !abort.signal.aborted) setPageError(e.message);
      });
    return () => abort.abort();
  }, [doc, page, zoom]);

  const turn = (by: number) => setPage((p) => Math.min(Math.max(p + by, 1), Math.max(pages, 1)));
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    // Vergrößert schieben die Pfeile den Ausschnitt.
    if (zoom > 0 || e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    turn(e.key === 'ArrowLeft' ? -1 : 1);
  };

  if (error)
    return (
      <p className="error-text" role="alert">
        {error}
      </p>
    );
  return (
    <div className="pdf-viewer" onKeyDown={onKey} data-testid="pdf-viewer">
      <div className="pdf-bar">
        <span className="pdf-pages">
          <button
            type="button"
            className="secondary"
            aria-label={t('pdfPrev')}
            aria-disabled={page <= 1}
            onClick={() => turn(-1)}
          >
            ◀
          </button>
          <span aria-live="polite">{t('pdfPageOf', { page, pages: pages || '…' })}</span>
          <button
            type="button"
            className="secondary"
            aria-label={t('pdfNext')}
            aria-disabled={page >= pages}
            onClick={() => turn(1)}
          >
            ▶
          </button>
        </span>
        <span className="pdf-pages">
          <button
            type="button"
            className="secondary"
            aria-label={t('pdfZoomOut')}
            disabled={zoom === 0}
            onClick={() => setZoom((z) => z - 1)}
          >
            −
          </button>
          <button
            type="button"
            className="secondary"
            aria-label={t('pdfZoomIn')}
            disabled={zoom === ZOOM_STEPS.length - 1}
            onClick={() => setZoom((z) => z + 1)}
          >
            +
          </button>
        </span>
        <a href={url} download>
          {t('pdfDownload')}
        </a>
      </div>
      <div className="pdf-frame" ref={frame} tabIndex={0} role="group" aria-label={title}>
        {pageError && (
          <p className="error-text" role="alert">
            {pageError}
          </p>
        )}
        {!doc && <p className="muted">{t('loading')}</p>}
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${title}, ${t('pdfPage', { page })}`}
          style={{ width: `${ZOOM_STEPS[zoom]! * 100}%` }}
          hidden={!doc}
        />
      </div>
    </div>
  );
}
