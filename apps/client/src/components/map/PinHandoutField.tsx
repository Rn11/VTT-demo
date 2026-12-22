import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { openHandout } from '../../lib/pins';
import { t } from '../../i18n';
import { Icon } from '../Icon';

type Props = {
  value: string | null;
  /** Notiz soll für Spieler sichtbar sein: Hinweis, wenn das Handout es nicht ist. */
  pinVisible: boolean;
  onChange: (handoutId: string | null) => void;
};

/** Handout zur Kartennotiz wählen, öffnen und bei Bedarf gleich freigeben (SL). */
export function PinHandoutField({ value, pinVisible, onChange }: Props) {
  const handouts = useGame((s) => s.handouts);
  const linked = value ? handouts[value] : undefined;
  const list = Object.values(handouts).sort((a, b) => a.title.localeCompare(b.title));
  if (!list.length) return null;
  return (
    <>
      <div className="row">
        <select
          className="grow"
          aria-label={t('pinHandout')}
          value={linked?.id ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">{t('pinNoHandout')}</option>
          {list.map((h) => (
            <option key={h.id} value={h.id}>
              {h.title}
            </option>
          ))}
        </select>
        {linked && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t('pinOpenHandout', { title: linked.title })}
            title={t('pinOpenHandout', { title: linked.title })}
            onClick={() => openHandout(linked.id)}
          >
            <Icon name="envelope" size={16} />
          </button>
        )}
      </div>
      {linked && pinVisible && linked.visibility !== 'all' && (
        <div className="row">
          <p className="flyout-note grow">
            {t(linked.visibility === 'none' ? 'pinHandoutHidden' : 'pinHandoutSome')}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'handout.update', id: linked.id, visibility: 'all' })}
          >
            {t('pinHandoutShare')}
          </button>
        </div>
      )}
    </>
  );
}
