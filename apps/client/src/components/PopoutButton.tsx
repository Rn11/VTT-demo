import { useNarrow } from '../lib/narrow';
import { openPopout, type PopoutTarget } from '../lib/popout';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

/** „In eigenem Fenster öffnen“; `onOpened` z. B. zum Schließen des Dialogs. */
export function PopoutButton({
  target,
  onOpened,
}: {
  target: PopoutTarget;
  onOpened?: () => void;
}) {
  const adventureId = useGame((s) => s.adventure?.id);
  // Ein eigenes Fenster zeigt immer die eigene Sicht, nicht die Spieleransicht der SL.
  const preview = useGame((s) => Boolean(s.me?.preview));
  const narrow = useNarrow();
  if (!adventureId || preview || narrow) return null;
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={t('popoutOpen')}
      title={t('popoutHint')}
      data-testid="popout"
      onClick={() => openPopout(adventureId, target) && onOpened?.()}
    >
      <Icon name="window" />
    </button>
  );
}
