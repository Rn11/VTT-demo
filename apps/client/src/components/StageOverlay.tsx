import { useEffect, useRef } from 'react';
import { assetUrl } from '../lib/api';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FormattedText } from './FormattedText';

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
        {stage.assetId && <img src={assetUrl(stage.assetId)} alt={stage.title} />}
        <figcaption>
          <strong>{stage.title}</strong>
          {stage.body && <FormattedText text={stage.body} />}
        </figcaption>
      </figure>
      <div className="stage-foot">
        <span className="muted">{t('stageClickClose')}</span>
        {isGm && (
          <>
            <span className="muted">· {t('stageShownTo', { who: shownTo })}</span>
            <CloseForAll />
          </>
        )}
      </div>
    </div>
  );
}
