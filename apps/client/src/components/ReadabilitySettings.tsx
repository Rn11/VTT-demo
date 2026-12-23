import {
  TEXT_SCALES,
  TEXT_SIZES,
  parseTextSize,
  useContrast,
  usePatterns,
  useTextSize,
} from '../lib/readability';
import { t } from '../i18n';

/** Menü „Mehr“: Schriftgröße, Kontrast und Muster, nur für dieses Gerät. */
export function ReadabilitySettings() {
  const text = useTextSize();
  const contrast = useContrast();
  const patterns = usePatterns();
  return (
    <div className="app-settings" role="group" aria-label={t('readability')}>
      <label>
        {t('textSize')}
        <select value={text.size} onChange={(e) => text.set(parseTextSize(e.target.value))}>
          {TEXT_SIZES.map((s) => (
            <option key={s} value={s}>
              {t(`textSize_${s}`, { percent: Math.round(TEXT_SCALES[s] * 100) })}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={contrast.on}
          onChange={(e) => contrast.set(e.target.checked)}
        />
        {t('highContrast')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={patterns.on}
          onChange={(e) => patterns.set(e.target.checked)}
        />
        {t('patterns')}
      </label>
      <p className="small muted">{t('patternsHint')}</p>
    </div>
  );
}
