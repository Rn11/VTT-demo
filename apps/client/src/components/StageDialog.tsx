import { useState, type FormEvent } from 'react';
import type { Handout } from '@vtt/shared';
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
  const ready = (handout !== null || assetId !== null) && (all || picked.length > 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    send({
      type: 'stage.show',
      handoutId: handout?.id ?? null,
      assetId: handout ? null : assetId,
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
      <form className="stack" onSubmit={submit}>
        {!handout && (
          <label>
            {t('image')}
            <ImagePicker value={assetId} onChange={setAssetId} />
          </label>
        )}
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
            {t('stageShow')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
