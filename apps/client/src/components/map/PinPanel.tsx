import { useEffect, useState } from 'react';
import {
  newPinInput,
  PIN_ICONS,
  PIN_TEXT_MAX,
  PIN_TITLE_MAX,
  type Pin,
  type PinIcon,
  type PinInput,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { t, type TextKey } from '../../i18n';
import { confirmDelete } from '../ui';
import { FormattedField } from '../FormattedField';
import { FormattedText } from '../FormattedText';
import { Icon } from '../Icon';

const ICON_KEY: Record<PinIcon, TextKey> = {
  info: 'pinIconInfo',
  alert: 'pinIconAlert',
  secret: 'pinIconSecret',
  star: 'pinIconStar',
  door: 'pinIconDoor',
  treasure: 'pinIconTreasure',
};

/**
 * Geöffnete Kartennotiz: Spieler lesen Titel und Text, die SL bearbeitet (auch neue an der
 * angeklickten Stelle), deckt auf oder löscht.
 */
export function PinPanel({ scene, isGm }: { scene: Scene; isGm: boolean }) {
  const open = useGame((s) => s.pinOpen);
  // Szenenwechsel schließt die Notiz (neue gehören zur alten Karte).
  useEffect(() => close, [scene.id]);
  if (!open) return null;
  if ('id' in open) {
    const pin = scene.pins.find((p) => p.id === open.id);
    if (!pin) return null;
    return isGm ? <PinEditor key={pin.id} sceneId={scene.id} pin={pin} /> : <PinReader pin={pin} />;
  }
  if (!isGm) return null;
  return (
    <PinEditor key={`${open.x},${open.y}`} sceneId={scene.id} pin={newPinInput(open.x, open.y)} />
  );
}

const close = () => useGame.getState().openPin(null);

function PinReader({ pin }: { pin: Pin }) {
  return (
    <section
      className="pin-panel"
      aria-label={pin.title || t('pinDefaultName')}
      data-testid="pin-panel"
    >
      <header className="row">
        <Icon name="pin" size={16} />
        <strong className="grow">{pin.title || t('pinDefaultName')}</strong>
        <CloseButton />
      </header>
      {pin.text && <FormattedText text={pin.text} />}
    </section>
  );
}

function CloseButton() {
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={t('close')}
      title={t('close')}
      onClick={close}
    >
      ×
    </button>
  );
}

function PinEditor({ sceneId, pin }: { sceneId: string; pin: PinInput }) {
  const [draft, setDraft] = useState<PinInput>(pin);
  const set = (patch: Partial<PinInput>) => setDraft((d) => ({ ...d, ...patch }));
  const save = () => {
    // Stelle vom aktuellen Stand (SL kann die Nadel bei offenem Feld verschoben haben).
    const now = pin.id
      ? useGame.getState().scenes[sceneId]?.pins.find((p) => p.id === pin.id)
      : undefined;
    const at = now ? { x: now.x, y: now.y } : {};
    send({ type: 'pin.save', sceneId, pin: { ...draft, ...at, title: draft.title.trim() } });
    close();
  };
  const remove = () => {
    if (!pin.id || !confirmDelete(pin.title || t('pinDefaultName'))) return;
    send({ type: 'pin.remove', sceneId, id: pin.id });
    close();
  };
  return (
    <section className="pin-panel" aria-label={t('pinTool')} data-testid="pin-panel">
      <header className="row">
        <Icon name="pin" size={16} />
        <input
          className="grow"
          aria-label={t('pinTitle')}
          placeholder={t('pinTitle')}
          maxLength={PIN_TITLE_MAX}
          value={draft.title}
          autoFocus={!pin.id}
          onChange={(e) => set({ title: e.target.value })}
        />
        <CloseButton />
      </header>
      <FormattedField
        label={t('pinText')}
        placeholder={t('pinText')}
        maxLength={PIN_TEXT_MAX}
        rows={5}
        value={draft.text}
        onChange={(text) => set({ text })}
      />
      <div className="row">
        <select
          aria-label={t('pinIcon')}
          value={draft.icon}
          onChange={(e) => set({ icon: e.target.value as PinIcon })}
        >
          {PIN_ICONS.map((i) => (
            <option key={i} value={i}>
              {t(ICON_KEY[i])}
            </option>
          ))}
        </select>
        <label className="grow">
          <input
            type="checkbox"
            checked={draft.visible}
            onChange={(e) => set({ visible: e.target.checked })}
          />{' '}
          {t('pinVisible')}
        </label>
      </div>
      {!draft.visible && <p className="flyout-note">{t('pinHiddenNote')}</p>}
      <div className="row">
        <button type="button" className="primary" onClick={save}>
          {t('save')}
        </button>
        {pin.id && (
          <button type="button" className="danger" onClick={remove}>
            <Icon name="trash" size={14} /> {t('delete')}
          </button>
        )}
      </div>
    </section>
  );
}
