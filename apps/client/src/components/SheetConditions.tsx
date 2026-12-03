import { CONDITIONS, type Character, type Condition } from '@vtt/shared';
import { send } from '../lib/socket';
import { t, type TextKey } from '../i18n';
import { CONDITION_ICONS } from './map/conditions';

/** Zustände am Bogen; laufen mit verknüpften Figuren auf der Karte mit. */
export function SheetConditions({ c, editable }: { c: Character; editable: boolean }) {
  const toggle = (cond: Condition) =>
    send({
      type: 'character.update',
      id: c.id,
      conditions: c.conditions.includes(cond)
        ? c.conditions.filter((x) => x !== cond)
        : [...c.conditions, cond],
    });
  const shown = editable ? CONDITIONS : CONDITIONS.filter((x) => c.conditions.includes(x));
  return (
    <fieldset>
      <legend>{t('conditions')}</legend>
      <div className="conditions" role="group" aria-label={t('conditions')}>
        {shown.length === 0 && <span className="muted small">–</span>}
        {shown.map((cond) => (
          <button
            key={cond}
            type="button"
            className={c.conditions.includes(cond) ? 'small' : 'secondary small'}
            aria-pressed={c.conditions.includes(cond)}
            disabled={!editable}
            onClick={() => toggle(cond)}
          >
            {CONDITION_ICONS[cond]} {t(`cond_${cond}` as TextKey)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
