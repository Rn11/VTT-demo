import { type HpLog as HpLogData } from '@vtt/shared';
import { send } from '../lib/socket';
import { hpLogLine } from '../lib/hpLog';
import { t } from '../i18n';

/** Angewendeter Schaden bzw. Heilung im Protokoll, mit einem Klick zurücknehmbar. */
export function HpLog({ messageId, hp }: { messageId: string; hp: HpLogData }) {
  return (
    <div className="hp-log" data-testid="hp-log">
      <ul className={hp.undone ? 'hp-log-list undone' : 'hp-log-list'}>
        {hp.targets.map((x) => (
          <li key={x.tokenId}>
            {x.delta < 0 ? '🩸' : '💚'} {hpLogLine(x)}
          </li>
        ))}
      </ul>
      {hp.typed && <span className="muted small">{t('hpTyped')}</span>}
      {hp.auto && !hp.undone && <span className="muted small">{t('autoHpDone')}</span>}
      {hp.undone && (
        <span className="muted small" data-testid="hp-undone">
          {t('hpUndone')}
        </span>
      )}
      {hp.undo && (
        <button
          type="button"
          className="small secondary"
          data-testid="hp-undo"
          title={t('hpUndoHint')}
          onClick={() => send({ type: 'hp.undo', messageId })}
        >
          ↶ {t('hpUndo')}
        </button>
      )}
    </div>
  );
}
