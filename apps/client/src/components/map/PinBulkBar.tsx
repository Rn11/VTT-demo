import { useState } from 'react';
import { PIN_ICONS, pinsToReveal, type PinIcon, type Scene } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import { Icon } from '../Icon';
import { PIN_ICON_KEY } from './PinPanel';

/** Werkzeug „Kartennotiz“ aktiv, keine Notiz offen: alle (oder ein Symbol) auf-/zudecken. */
export function PinBulkBar({ scene }: { scene: Scene }) {
  const active = useGame((s) => s.mapTool === 'pin' && !s.pinOpen && !s.lootOpen);
  const [icon, setIcon] = useState<PinIcon | null>(null);
  if (!active || !scene.pins.length) return null;
  const button = (visible: boolean) => {
    const count = pinsToReveal(scene.pins, visible, icon).length;
    return (
      <button
        type="button"
        className="secondary grow"
        disabled={!count}
        onClick={() => send({ type: 'pin.reveal', sceneId: scene.id, visible, icon })}
      >
        {t(visible ? 'pinRevealAll' : 'pinHideAll', { n: count })}
      </button>
    );
  };
  return (
    <section className="pin-panel" aria-label={t('pinBulk')} data-testid="pin-bulk">
      <header className="row">
        <Icon name="pin" size={16} />
        <strong className="grow">{t('pinBulk')}</strong>
      </header>
      <select
        aria-label={t('pinIcon')}
        value={icon ?? ''}
        onChange={(e) => setIcon((e.target.value || null) as PinIcon | null)}
      >
        <option value="">{t('pinAllIcons')}</option>
        {PIN_ICONS.map((i) => (
          <option key={i} value={i}>
            {t(PIN_ICON_KEY[i])}
          </option>
        ))}
      </select>
      <div className="row">
        {button(true)}
        {button(false)}
      </div>
    </section>
  );
}
