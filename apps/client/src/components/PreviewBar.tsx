import { t } from '../i18n';
import { socket } from '../lib/socket';
import { useGame } from '../lib/store';
import { Icon } from './Icon';

/** Spieleransicht der SL: deutliche Leiste mit Name und Ausgang (Rahmen: `.previewing`). */
export function PreviewBar() {
  const name = useGame((s) => (s.me?.preview ? s.me.name : null));
  if (name === null) return null;
  return (
    <div className="preview-bar" role="status" data-testid="preview-bar">
      <Icon name="eye" />
      <strong>{t('previewOf', { name })}</strong>
      <span>{t('previewNote')}</span>
      <button type="button" className="small" onClick={() => socket.viewAs(null)}>
        {t('previewEnd')}
      </button>
    </div>
  );
}
