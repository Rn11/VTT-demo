import { t } from '../i18n';
import { useGame } from '../lib/store';

/** Fest am oberen Rand, auch bei gescrollter Seite: Verbindung weg, Server aktualisiert. */
export function TableNotes() {
  const offline = useGame((s) => s.status === 'offline');
  const outdated = useGame((s) => s.outdated);
  if (!offline && !outdated) return null;
  return (
    <div className="table-notes" role="status">
      {offline && <span className="badge warn">{t('offline')}</span>}
      {!offline && outdated && (
        <span className="badge">
          {t('outdated')}{' '}
          <button type="button" className="small" onClick={() => location.reload()}>
            {t('outdatedReload')}
          </button>
        </span>
      )}
    </div>
  );
}
