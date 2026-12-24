import { useId, useState } from 'react';
import { EDITIONS, type Edition } from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';

/** Was sich mit dem Wechsel ändert, in der Reihenfolge der Wichtigkeit. */
const CONSEQUENCES: Record<Edition, readonly TextKey[]> = {
  '2024': [
    'edition2024Exhaustion',
    'edition2024Surprise',
    'edition2024Grapple',
    'edition2024Turn',
    'edition2024Conditions',
    'edition2024Rest',
    'edition2024Compendium',
  ],
  '2014': [
    'edition2014Exhaustion',
    'edition2014Surprise',
    'edition2014Grapple',
    'edition2014Turn',
    'edition2014Conditions',
    'edition2014Rest',
    'edition2014Compendium',
  ],
};

/** Regelstand des Abenteuers wählen (SL); vor dem Wechsel stehen die Folgen da. */
export function EditionPicker() {
  const edition = useGame(editionOf);
  const [picked, setPicked] = useState<Edition | null>(null);
  const titleId = useId();
  const next = picked === edition ? null : picked;
  return (
    <div className="edition-picker">
      <label>
        <span>{t('edition')}</span>
        <select
          value={next ?? edition}
          data-testid="edition-select"
          onChange={(e) => setPicked(e.target.value as Edition)}
        >
          {EDITIONS.map((e) => (
            <option key={e} value={e}>
              {t('editionName', { edition: e })}
            </option>
          ))}
        </select>
      </label>
      {next && (
        <section
          className="edition-confirm"
          aria-labelledby={titleId}
          data-testid="edition-confirm"
        >
          <p id={titleId} role="status">
            <strong>{t('editionConfirm', { edition: next })}</strong>
          </p>
          <ul>
            {CONSEQUENCES[next].map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
            <li>{t('editionKeeps')}</li>
          </ul>
          <div className="row wrap">
            <button
              type="button"
              className="small"
              onClick={() => {
                send({ type: 'edition.set', edition: next });
                setPicked(null);
              }}
            >
              {t('editionSwitch', { edition: next })}
            </button>
            <button type="button" className="secondary small" onClick={() => setPicked(null)}>
              {t('cancel')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
