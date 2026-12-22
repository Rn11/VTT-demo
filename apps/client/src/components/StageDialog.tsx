import { useEffect, useRef, useState, type FormEvent } from 'react';
import { isPdfAsset, PDF_MAX_PAGES, type Handout } from '@vtt/shared';
import { ensurePdfPage } from '../lib/pdfStage';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { ImagePicker, Modal } from './ui';

/**
 * SL: Handout oder Bibliotheksbild auf die Bühne bringen – allen oder ausgewählten Spielern.
 * Gibt das Handout nicht frei (Sichtbarkeit bleibt), zeigt es nur groß an.
 */
export function StageDialog({ handout, onDone }: { handout: Handout | null; onDone: () => void }) {
  const players = Object.values(useGame((s) => s.players));
  const [assetId, setAssetId] = useState<string | null>(null);
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = handout ? handout.assetId : assetId;
  const pdf = shown !== null && isPdfAsset(shown);
  const ready = !busy && (handout !== null || assetId !== null) && (all || picked.length > 0);

  /** Abgebrochen, während die Seite noch hochlädt: nichts mehr zeigen. */
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (pdf) {
      setBusy(true);
      setError(null);
      try {
        await ensurePdfPage(shown, page);
      } catch (err) {
        setError((err as Error).message);
        setBusy(false);
        return;
      }
      if (!alive.current) return;
    }
    send({
      type: 'stage.show',
      handoutId: handout?.id ?? null,
      assetId: handout ? null : assetId,
      ...(pdf && { page }),
      playerIds: all ? null : picked,
    });
    onDone();
  };
  const toggle = (id: string, on: boolean) =>
    setPicked((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));

  return (
    <Modal
      title={handout ? t('stageShowNamed', { title: handout.title }) : t('stageShowImage')}
      onClose={onDone}
    >
      <form className="stack" onSubmit={(e) => void submit(e)}>
        {!handout && (
          <label>
            {t('imageOrPdf')}
            <ImagePicker value={assetId} onChange={setAssetId} pdf />
          </label>
        )}
        {pdf && (
          <label>
            {t('pdfStagePage')}
            <input
              type="number"
              min={1}
              max={PDF_MAX_PAGES}
              required
              value={page || ''}
              onChange={(e) => setPage(Math.trunc(Number(e.target.value)))}
              data-testid="stage-page"
            />
            <span className="muted small">{t('pdfStageHint')}</span>
          </label>
        )}
        {error && <p className="error-text">{error}</p>}
        <fieldset className="stack">
          <legend>{t('stageTo')}</legend>
          <label className="check">
            <input type="radio" checked={all} onChange={() => setAll(true)} />
            {t('stageAll')}
          </label>
          <label className="check">
            <input type="radio" checked={!all} onChange={() => setAll(false)} />
            {t('stageSome')}
          </label>
          {!all && (
            <div className="player-checks">
              {players.length === 0 && <em>{t('noPlayersYet')}</em>}
              {players.map((p) => (
                <label key={p.id} className="check">
                  <input
                    type="checkbox"
                    checked={picked.includes(p.id)}
                    onChange={(e) => toggle(p.id, e.target.checked)}
                  />
                  <span style={{ color: p.color }}>{p.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div className="row end">
          <button type="button" className="secondary" onClick={onDone}>
            {t('cancel')}
          </button>
          <button type="submit" disabled={!ready} data-testid="stage-submit">
            {busy ? t('loading') : t('stageShow')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
