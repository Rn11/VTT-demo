import type { Condition } from '@vtt/shared';
import { conditionKey } from '../lib/rules';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { CONDITION_ICONS } from './map/conditions';

/** Zustand als Knopf: Antippen erklärt ihn in der Regelhilfe. */
export function ConditionChip({ condition }: { condition: Condition }) {
  const name = t(`cond_${condition}` as TextKey);
  return (
    <button
      type="button"
      className="chip cond-chip"
      title={t('condExplain', { name })}
      onClick={() => useGame.getState().openRules([conditionKey(condition)])}
    >
      {CONDITION_ICONS[condition]} {name}
    </button>
  );
}

/** Erklärung zu den aktiven Zuständen, wo die Knöpfe selbst nur an- und ausschalten. */
export function ConditionHelp({ conditions }: { conditions: readonly Condition[] }) {
  if (!conditions.length) return null;
  return (
    <div className="cond-help" role="group" aria-label={t('condHelp')}>
      <span className="muted small">{t('condHelp')}</span>
      {conditions.map((c) => (
        <ConditionChip key={c} condition={c} />
      ))}
    </div>
  );
}
