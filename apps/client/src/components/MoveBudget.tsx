import { useShallow } from 'zustand/react/shallow';
import type { Combatant } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { combatantToken, meters, moveBudget } from '../lib/movement';
import { t } from '../i18n';
import { isOwn } from '../lib/ownTurn';
import { useMapless } from '../lib/zones';

type Props = { c: Combatant };

/** Restbewegung der Figur am Zug, dezent; SL und Besitzer schalten Spurt um. */
export function MoveBudget({ c }: Props) {
  const budget = useGame(useShallow((s) => moveBudget(s, c)));
  const mayDash = useGame((s) => s.me?.role === 'gm' || isOwn(s, c));
  const prone = useGame((s) => !!combatantToken(s, c)?.conditions.includes('prone'));
  const { moved, limit, dash } = budget;
  const { riding, rode, rideLimit } = budget;
  // Ohne Karte zählen keine Meter: Aufstehen bleibt, Rest und Spurt entfallen.
  const mapless = useMapless();
  const over =
    (limit !== null && moved > limit) || (riding && rideLimit !== null && rode > rideLimit);
  const label = (used: number, max: number | null) =>
    max === null
      ? t('moveUsed', { moved: meters(used) })
      : t('moveLeft', { left: meters(Math.max(0, max - used)), limit: meters(max) });
  if (mapless && !(mayDash && prone)) return null;
  return (
    <span className={`move-budget${over ? ' over' : ''}`} data-testid="move-budget">
      {!mapless && <span title={t('moveHint')}>👣 {label(moved, limit)}</span>}
      {!mapless && riding && (
        <span title={t('rideHint')} data-testid="ride-budget">
          <span aria-hidden>🐎</span> <span className="sr-only">{t('rideHint')}: </span>
          {label(rode, rideLimit)}
        </span>
      )}
      {mayDash && prone && (
        <button
          type="button"
          className="icon stand"
          title={t('standUpHint')}
          aria-label={t('standUp')}
          onClick={() => send({ type: 'combat.stand' })}
        >
          🧍
        </button>
      )}
      {mayDash && !mapless && (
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
