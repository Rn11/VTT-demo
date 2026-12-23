import { useState } from 'react';
import { FIELD_CM_MAX, FIELD_CM_MIN, measuredPxPerCm, useTableDevice } from '../lib/tableScreen';
import { t } from '../i18n';
import { FullscreenSwitch } from './AppSettings';
import { NumField } from './NumField';
import { Modal } from './ui';

/** Je länger der Balken, desto genauer die Messung; der Rest ist Rand des Dialogs. */
const BAR_MAX_PX = 700;
const BAR_MARGIN_PX = 120;
const BAR_CM_MIN = 0.5;
const BAR_CM_MAX = 500;

/** Einmal messen: Balken am Bildschirm mit dem Lineal vergleichen. */
function RulerCheck() {
  const { device, set } = useTableDevice();
  const [bar] = useState(() => Math.min(BAR_MAX_PX, Math.max(80, innerWidth - BAR_MARGIN_PX)));
  const measured =
    device.pxPerCm === null
      ? null
      : Math.round(((bar * devicePixelRatio) / device.pxPerCm) * 10) / 10;
  return (
    <>
      <p className="small">{t('tableRulerHint')}</p>
      <div className="table-ruler" style={{ width: bar }} data-testid="table-ruler" />
      <div className="row">
        <label>
          {t('tableBarCm')}
          <NumField
            value={measured}
            min={BAR_CM_MIN}
            max={BAR_CM_MAX}
            decimal
            nullable
            onCommit={(cm) => {
              // Unverändert verlassen: gemerkten, genaueren Wert behalten.
              if (cm === measured) return;
              const pxPerCm = cm === null ? null : measuredPxPerCm(bar, devicePixelRatio, cm);
              set({ pxPerCm, real: pxPerCm !== null });
            }}
          />
        </label>
        <label>
          {t('tableFieldCm')}
          <NumField
            value={device.fieldCm}
            min={FIELD_CM_MIN}
            max={FIELD_CM_MAX}
            decimal
            onCommit={(cm) => cm !== null && set({ fieldCm: cm })}
          />
        </label>
      </div>
    </>
  );
}

/** Dieses Gerät als Tisch-Bildschirm einrichten, ein- und ausschalten. */
export function TableScreenDialog({ onClose }: { onClose: () => void }) {
  const { device, set } = useTableDevice();
  const [real, setReal] = useState(device.real);
  const pickReal = (want: boolean) => {
    setReal(want);
    set({ real: want && device.pxPerCm !== null });
  };
  return (
    <Modal title={t('tableScreen')} onClose={onClose}>
      <div className="stack">
        <p className="muted">{t('tableScreenIntro')}</p>
        <label className="check">
          <input type="checkbox" checked={real} onChange={(e) => pickReal(e.target.checked)} />{' '}
          {t('tableReal')}
        </label>
        {real && <RulerCheck />}
        <FullscreenSwitch />
        <div className="row end">
          <button
            type="button"
            className={device.on ? 'secondary' : undefined}
            onClick={() => {
              set({ on: !device.on });
              onClose();
            }}
          >
            {t(device.on ? 'tableScreenOff' : 'tableScreenOn')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
