import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

const usePaused = (): boolean => useGame((s) => s.adventure?.paused === true);

/** Kopfzeile der SL: Spiel anhalten oder fortsetzen. */
export function PauseButton() {
  const paused = usePaused();
  return (
    <button
      type="button"
      className={paused ? 'small' : 'secondary small'}
      title={`${t(paused ? 'resumeGame' : 'pauseGame')}: ${t('pauseGameHint')}`}
      onClick={() => send({ type: 'game.pause', paused: !paused })}
    >
      <Icon name={paused ? 'play' : 'pause'} />{' '}
      <span className="wide-label">{t(paused ? 'resumeGame' : 'pauseGame')}</span>
    </button>
  );
}

/** Hinweis über der Karte, für alle am Tisch. */
export function PauseBanner() {
  if (!usePaused()) return null;
  return (
    <div className="pause-banner" role="status" data-testid="pause-banner">
      <Icon name="pause" /> <strong>{t('pausedTitle')}</strong>
      <span className="muted">{t('pausedHint')}</span>
    </div>
  );
}
