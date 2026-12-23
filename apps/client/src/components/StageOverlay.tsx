import { useEffect, useRef, useState } from 'react';
import { pdfPageUrl } from '../lib/api';
import { ensurePdfPage, pdfPageCount } from '../lib/pdfStage';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FormattedText } from './FormattedText';
import { TextRefContext } from './TextRef';
import { AssetImage } from './MovingImage';

/** Empfänger als Text für die SL. */
function useShownTo(): string {
  const ids = useGame((s) => s.stage?.playerIds ?? null);
  const players = useGame((s) => s.players);
  if (!ids) return t('stageAll');
  return ids.map((id) => players[id]?.name ?? '?').join(', ');
}

function CloseForAll() {
  return (
    <button
      type="button"
      className="secondary"
      onClick={(e) => {
        e.stopPropagation();
        send({ type: 'stage.close' });
      }}
    >
      {t('stageCloseAll')}
    </button>
  );
}

/** SL: in der gezeigten PDF blättern. Alle Empfänger sehen dieselbe Seite. */
function StagePages({ n, assetId, page }: { n: number; assetId: string; page: number }) {
  const [pages, setPages] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    pdfPageCount(assetId)
      .then((n) => current && setPages(n))
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [assetId]);

  // `aria-disabled` statt `disabled`: Sonst verlöre der Knopf beim Blättern den Tastaturfokus.
  const canBack = !busy && page > 1;
  const canNext = !busy && pages !== null && page < pages;
  const turn = async (to: number) => {
    setBusy(true);
    setError(null);
    try {
      await ensurePdfPage(assetId, to);
      // Inzwischen geschlossen oder etwas anderes gezeigt: nicht mehr blättern.
      if (useGame.getState().stage?.n !== n) return;
      send({ type: 'stage.page', n, page: to });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="pdf-pages" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="secondary"
        aria-label={t('pdfPrev')}
        aria-disabled={!canBack}
        onClick={() => canBack && void turn(page - 1)}
      >
        ◀
      </button>
      <span data-testid="stage-pages">{t('pdfPageOf', { page, pages: pages ?? '…' })}</span>
      <button
        type="button"
        className="secondary"
        aria-label={t('pdfNext')}
        aria-disabled={!canNext}
        onClick={() => canNext && void turn(page + 1)}
      >
        ▶
      </button>
      {error && <span className="error-text">{error}</span>}
    </span>
  );
}

/**
 * Bühne: Die SL zeigt ein Bild/Handout bildschirmfüllend (sanft eingeblendet).
 * Klick oder Esc schließt es nur bei mir; die SL kann es für alle schließen.
 */
export function StageOverlay() {
  const stage = useGame((s) => s.stage);
  const hidden = useGame((s) => !s.stage || s.stage.n === s.stageDismissed);
  const dismiss = useGame((s) => s.dismissStage);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const shownTo = useShownTo();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hidden) return;
    // Fokus auf die Bühne (Tastatur, Screenreader), vorherigen danach zurückgeben.
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      dismiss();
    };
    // Erfassungsphase: Esc schließt nur die Bühne, nicht darunterliegende Dialoge.
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
  }, [hidden, dismiss]);

  if (!stage) return null;
  if (hidden) {
    // SL hat das Bild bei sich weggeklickt: kleiner Hinweis, solange es bei den Spielern offen ist.
    if (!isGm) return null;
    return (
      <div className="stage-pill" data-testid="stage-pill">
        <span>
          {t('stageActive', { title: stage.title })} · {shownTo}
        </span>
        <CloseForAll />
      </div>
    );
  }
  return (
    <div
      key={stage.n}
      className="stage"
      role="dialog"
      aria-modal="true"
      aria-label={stage.title}
      data-testid="stage"
      ref={ref}
      tabIndex={-1}
      onClick={dismiss}
    >
      <figure className="stage-figure">
        {stage.assetId && stage.page === null && (
          <AssetImage assetId={stage.assetId} alt={stage.title} />
        )}
        {stage.assetId && stage.page !== null && (
          <img
            src={pdfPageUrl(stage.assetId, stage.page)}
            alt={`${stage.title}, ${t('pdfPage', { page: stage.page })}`}
          />
        )}
        <figcaption>
          <strong>{stage.title}</strong>
          {stage.body && (
            <TextRefContext value={{ secret: stage.playerIds !== null, onFollow: dismiss }}>
              <FormattedText text={stage.body} />
            </TextRefContext>
          )}
        </figcaption>
      </figure>
      <div className="stage-foot">
        <span className="muted">{t('stageClickClose')}</span>
        {isGm && (
          <>
            <span className="muted">· {t('stageShownTo', { who: shownTo })}</span>
            {stage.assetId && stage.page !== null && (
              <StagePages key={stage.n} n={stage.n} assetId={stage.assetId} page={stage.page} />
            )}
            <CloseForAll />
          </>
        )}
      </div>
    </div>
  );
}
