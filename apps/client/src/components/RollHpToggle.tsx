import { useRollHp } from '../lib/rollHp';
import { t } from '../i18n';

/** Beim Setzen von Monstern TP würfeln (gilt auf diesem Gerät für alle Stellen). */
export function RollHpToggle() {
  const { on, set } = useRollHp();
  return (
    <label className="check small" title={t('rollHpHint')}>
      <input
        type="checkbox"
        checked={on}
        data-testid="roll-hp-toggle"
        onChange={(e) => set(e.target.checked)}
      />{' '}
      {t('rollHp')}
    </label>
  );
}
