import { useEffect, useRef, useState } from 'react';
import {
  LIGHT_KINDS,
  LIGHT_MAX,
  LIGHT_MIN,
  LIGHT_PRESETS,
  type LightKind,
  type LightLook,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import { Icon } from '../Icon';
import { NumField } from '../NumField';

/** Ausklappfeld „Lichter“ (nur SL): gewähltes Licht einstellen, sonst das nächste neue. */
export function LightTools({ scene }: { scene: Scene }) {
  const lightId = useGame((s) => s.lightId);
  const draft = useGame((s) => s.lightLook);
  const setLook = useGame((s) => s.setLightLook);
  const selectLight = useGame((s) => s.selectLight);
  const light = scene.lights.find((l) => l.id === lightId);
  const look: LightLook = light ?? draft;
  // Neue Lichter übernehmen, was zuletzt eingestellt wurde.
  const change = (patch: Partial<LightLook>) => {
    setLook(patch);
    if (light) send({ type: 'light.update', sceneId: scene.id, id: light.id, patch });
  };
  return (
    <div className="prop-tools" data-testid="light-tools">
      <p className="flyout-note">{light ? t('lightSelected') : t('lightNew')}</p>
      {scene.darkness <= 0 && <p className="flyout-note">{t('lightNeedsDark')}</p>}
      {light && (
        <label className="flyout-check">
          <input
            type="checkbox"
            checked={light.on}
            onChange={(e) =>
              send({
                type: 'light.update',
                sceneId: scene.id,
                id: light.id,
                patch: { on: e.target.checked },
              })
            }
          />
          {t('lightOn')}
        </label>
      )}
      {light && (
        <label className="flyout-check" title={t('lightUsableHint')}>
          <input
            type="checkbox"
            checked={light.usable ?? false}
            onChange={(e) =>
              send({
                type: 'light.update',
                sceneId: scene.id,
                id: light.id,
                patch: { usable: e.target.checked },
              })
            }
          />
          {t('lightUsable')}
        </label>
      )}
      <label className="prop-field">
        <span>{t('lightKind')}</span>
        <select
          value={look.kind}
          onChange={(e) => change(LIGHT_PRESETS[e.target.value as LightKind])}
        >
          {LIGHT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`lightKind_${k}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="prop-pair">
        <label className="prop-field">
          <span>{t('lightRadius')}</span>
          <NumField
            key={light?.id}
            value={look.radius}
            min={LIGHT_MIN}
            max={LIGHT_MAX}
            decimal
            onCommit={(radius) => {
              if (radius !== null && radius !== look.radius) change({ radius });
            }}
          />
        </label>
        <label className="prop-field">
          <span>{t('lightColor')}</span>
          <ColorField key={light?.id} value={look.color} onCommit={(color) => change({ color })} />
        </label>
      </div>
      <p className="flyout-note">{t('lightRadiusHint')}</p>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={look.flicker}
          onChange={(e) => change({ flicker: e.target.checked })}
        />
        {t('lightFlicker')}
      </label>
      {light && (
        <button
          type="button"
          className="secondary danger-soft"
          onClick={() => {
            send({ type: 'light.remove', sceneId: scene.id, id: light.id });
            selectLight(null);
          }}
        >
          <Icon name="trash" /> {t('delete')}
        </button>
      )}
    </div>
  );
}

/** So lange (ms) muss die Farbauswahl ruhen, bevor sie zählt: Ziehen im Farbfeld meldet jeden Schritt. */
const COLOR_SETTLE_MS = 250;

function ColorField({ value, onCommit }: { value: string; onCommit: (color: string) => void }) {
  const [shown, setShown] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setShown(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <input
      type="color"
      value={shown}
      onChange={(e) => {
        const color = e.target.value;
        setShown(color);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onCommit(color), COLOR_SETTLE_MS);
      }}
    />
  );
}
