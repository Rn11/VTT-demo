import { ZONES_MAX, ZONE_GAPS, ZONE_NAME_MAX, type Scene, type ZoneInput } from '@vtt/shared';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { saveZones, zoneInputs } from '../../lib/zones';
import { Icon } from '../Icon';
import { confirmDelete } from '../ui';

/** Name einer Gruppe; gespeichert wird beim Verlassen des Felds. */
function NameField({ value, onSave }: { value: string; onSave: (name: string) => void }) {
  const [name, setName] = useState(value);
  useEffect(() => setName(value), [value]);
  return (
    <input
      className="grow"
      aria-label={t('zoneName')}
      value={name}
      maxLength={ZONE_NAME_MAX}
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={() => {
        const next = name.trim();
        if (!next) setName(value);
        else if (next !== value) onSave(next);
      }}
    />
  );
}

/** Gruppen einer Szene ohne Karte einrichten (nur SL): Name, Abstand, verborgen, Reihenfolge. */
export function ZoneSettings({ scene }: { scene: Scene }) {
  const zones = zoneInputs(scene.zones ?? []);
  // Letzter eigener Stand: Wer ein Feld verlässt und gleich einen Knopf drückt, verliert den Namen nicht.
  const latest = useRef(zones);
  useEffect(() => {
    latest.current = zoneInputs(scene.zones ?? []);
  }, [scene.zones]);
  const save = (next: ZoneInput[]) => {
    if (saveZones(scene.id, next)) latest.current = next;
  };
  const change = (i: number, patch: Partial<ZoneInput>) =>
    save(latest.current.map((z, k) => (k === i ? { ...z, ...patch } : z)));
  const shift = (i: number, by: -1 | 1) => {
    const list = latest.current;
    const [a, b] = [list[i], list[i + by]];
    if (!a || !b) return;
    save(list.map((z, k) => (k === i ? b : k === i + by ? a : z)));
  };
  return (
    <fieldset className="zone-settings" data-testid="zone-settings">
      <legend>{t('zones')}</legend>
      <p className="muted small">{t('zonesHint')}</p>
      <ol>
        {zones.map((z, i) => (
          <li key={z.id}>
            {i > 0 && (
              <label className="inline small">
                {t('zoneGapTo', { name: zones[i - 1]!.name })}
                <select
                  value={z.gap}
                  onChange={(e) =>
                    change(i, { gap: ZONE_GAPS.find((g) => g === e.target.value) ?? 'near' })
                  }
                >
                  {ZONE_GAPS.map((g) => (
                    <option key={g} value={g}>
                      {t(`zoneGap_${g}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="row">
              <NameField value={z.name} onSave={(name) => change(i, { name })} />
              <button
                type="button"
                className="icon"
                aria-label={`${t('zoneUp')}: ${z.name}`}
                title={t('zoneUp')}
                disabled={i === 0}
                onClick={() => shift(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`${t('zoneDown')}: ${z.name}`}
                title={t('zoneDown')}
                disabled={i === zones.length - 1}
                onClick={() => shift(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`${t('delete')}: ${z.name}`}
                title={t('zoneDeleteHint')}
                disabled={zones.length === 1}
                onClick={() =>
                  confirmDelete(z.name) && save(latest.current.filter((_, k) => k !== i))
                }
              >
                <Icon name="trash" />
              </button>
            </div>
            <label className="check small">
              <input
                type="checkbox"
                checked={!!z.hidden}
                onChange={(e) => change(i, { hidden: e.target.checked || undefined })}
              />{' '}
              {t('zoneHiddenLabel')}
            </label>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="secondary small"
        disabled={zones.length >= ZONES_MAX}
        onClick={() =>
          save([
            ...latest.current,
            { name: t('zoneNew', { n: String(zones.length + 1) }), gap: 'near' },
          ])
        }
      >
        + {t('zoneAdd')}
      </button>
    </fieldset>
  );
}
