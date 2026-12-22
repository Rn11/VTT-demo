import { useState } from 'react';
import type { RollTable } from '@vtt/shared';
import { assetUrl } from '../lib/api';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { ImagePicker } from './ui';

/** Bilder zu einzelnen Einträgen: Zeile wählen, Bild wählen. */
export function TableImages({ table }: { table: RollTable }) {
  const [chosen, setChosen] = useState(0);
  const index = Math.min(chosen, table.rows.length - 1);
  const withImage = table.images.flatMap((assetId, i) => (assetId ? [{ assetId, i }] : []));
  return (
    <details>
      <summary>
        {t('tableImages')} ({withImage.length})
      </summary>
      <div className="stack">
        <label className="row">
          {t('tableImageRow')}
          <select
            className="grow"
            value={index}
            onChange={(e) => setChosen(Number(e.target.value))}
          >
            {table.rows.map((row, i) => (
              <option key={i} value={i}>
                {i + 1}. {row}
              </option>
            ))}
          </select>
        </label>
        <ImagePicker
          value={table.images[index] ?? null}
          onChange={(assetId) => send({ type: 'table.image', id: table.id, index, assetId })}
          label={t('tableImagePick')}
        />
        {withImage.length > 0 && (
          <ul className="table-row-images">
            {withImage.map(({ assetId, i }) => (
              <li key={i}>
                <button
                  type="button"
                  className="link"
                  title={table.rows[i]}
                  aria-label={`${i + 1}. ${table.rows[i]}`}
                  onClick={() => setChosen(i)}
                >
                  <img src={assetUrl(assetId, true)} alt="" className="thumb-small" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
