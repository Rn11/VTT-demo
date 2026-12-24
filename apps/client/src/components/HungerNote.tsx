import {
  HIT_DICE_TEMPLATES,
  hungerDays,
  hungerLimit,
  restsHungry,
  type Character,
} from '@vtt/shared';
import { t } from '../i18n';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';

/** Hunger im Bogen: Tage ohne Essen, was daraus folgt, und der Knopf zum Sattessen. */
export function HungerNote({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const days = hungerDays(c.values);
  if (days === 0) return null;
  const limit = hungerLimit(edition, c);
  const effects = [
    ...(restsHungry(c) ? [t('hungerNoRest')] : []),
    ...(HIT_DICE_TEMPLATES.has(c.templateId) ? [t('hungerNoRelief')] : []),
    ...(limit === null ? [] : [days < limit ? t('hungerSoon', { n: limit + 1 }) : t('hungerNow')]),
  ];
  return (
    <p className="small exhaustion-note" data-testid="hunger-note">
      <strong>{t('hunger', { n: days })}</strong>
      {effects.length > 0 && `: ${effects.join(' · ')}`}{' '}
      {editable && (
        <button
          type="button"
          className="secondary small"
          title={t('hungerEatHint')}
          onClick={() => send({ type: 'food.eat', characterId: c.id })}
        >
          <span aria-hidden="true">🍞</span> {t('hungerEat')}
        </button>
      )}
    </p>
  );
}
