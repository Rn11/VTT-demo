import { useShallow } from 'zustand/react/shallow';
import type { Combatant } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { meters, moveBudget } from '../lib/movement';
import { t } from '../i18n';
import { isOwn } from '../lib/ownTurn';

type Props = { c: Combatant };

/** Restbewegung der Figur am Zug, dezent; SL und Besitzer schalten Spurt um. */
export function MoveBudget({ c }: Props) {
  const budget = useGame(useShallow((s) => moveBudget(s, c)));
  const mayDash = useGame((s) => s.me?.role === 'gm' || isOwn(s, c));
  const { moved, limit, dash } = budget;
  const over = limit !== null && moved > limit;
  const label =
    limit === null
      ? t('moveUsed', { moved: meters(moved) })
      : t('moveLeft', { left: meters(Math.max(0, limit - moved)), limit: meters(limit) });
  return (
    <span className={`move-budget${over ? ' over' : ''}`} data-testid="move-budget">
      <span title={t('moveHint')}>👣 {label}</span>
      {mayDash && (
        <button
          type="button"
          className={`icon dash${dash ? ' active' : ''}`}
          aria-pressed={dash}
          title={t('dashHint')}
          aria-label={t('dash')}
          onClick={() => send({ type: 'combat.dash', on: !dash })}
        >
          🏃
        </button>
      )}
    </span>
  );
}
