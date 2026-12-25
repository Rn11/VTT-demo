import { useEffect, useState } from 'react';
import { SHEET_LOG_KEEP, type Character, type SheetLogEntry } from '@vtt/shared';
import { t } from '../i18n';
import { causeText, changeText, logTime } from '../lib/sheetLog';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { Modal } from './ui';

/** Aktionen ändern den Bogen oft in mehreren Schritten: einmal danach fragen genügt. */
const RELOAD_MS = 250;

function Entry({ templateId, e }: { templateId: string; e: SheetLogEntry }) {
  return (
    <li tabIndex={-1} className={e.undone ? 'sheet-log-entry undone' : 'sheet-log-entry'}>
      <div className="sheet-log-head">
        <strong>{causeText(e)}</strong>
        <span className="muted small">
          {e.author || t('sheetLogTable')} · <time>{logTime(e.at)}</time>
        </span>
        {e.undone && <span className="muted small">{t('hpUndone')}</span>}
        {e.undo && (
          <button
            type="button"
            className="small secondary"
            aria-label={`${t('hpUndo')}: ${causeText(e)}, ${logTime(e.at)}`}
            onClick={(ev) => {
              // Der Knopf verschwindet gleich: Fokus bleibt beim Eintrag.
              ev.currentTarget.closest('li')?.focus();
              send({ type: 'sheet.undo', id: e.id });
            }}
          >
            <span aria-hidden="true">↶</span> {t('hpUndo')}
          </button>
        )}
      </div>
      <ul className="sheet-log-changes">
        {e.changes.map((c, i) => (
          <li key={i}>{changeText(templateId, c)}</li>
        ))}
      </ul>
      {e.elsewhere && <span className="muted small">{t('sheetLogElsewhere')}</span>}
    </li>
  );
}

function SheetLogDialog({ c, onClose }: { c: Character; onClose: () => void }) {
  const entries = useGame((s) => (s.sheetLog?.characterId === c.id ? s.sheetLog.entries : null));
  // Jede Änderung am Bogen kann einen neuen Eintrag bringen.
  useEffect(() => {
    const timer = setTimeout(
      () => send({ type: 'sheet.log', characterId: c.id }),
      useGame.getState().sheetLog?.characterId === c.id ? RELOAD_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [c]);
  return (
    <Modal title={t('sheetLogOf', { name: c.name })} onClose={onClose}>
      <p className="muted small">{t('sheetLogHint', { count: SHEET_LOG_KEEP })}</p>
      {!entries && <p className="muted">{t('loading')}</p>}
      {entries?.length === 0 && <p className="empty">{t('sheetLogEmpty')}</p>}
      {entries && entries.length > 0 && (
        <ol className="sheet-log" data-testid="sheet-log">
          {entries.map((e) => (
            <Entry key={e.id} templateId={c.templateId} e={e} />
          ))}
        </ol>
      )}
    </Modal>
  );
}

/** Wer hat wann was am Bogen geändert (Besitzer und SL)? */
export function SheetLogButton({ c }: { c: Character }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        {t('sheetLog')}
      </button>
      {open && <SheetLogDialog c={c} onClose={() => setOpen(false)} />}
    </>
  );
}
