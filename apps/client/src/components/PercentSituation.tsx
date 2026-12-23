import { COVER_CHOICES, TENS_MAX, type PercentSystem } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { tensText } from './PercentRoll';

const STEPS = Array.from({ length: 2 * TENS_MAX + 1 }, (_, i) => TENS_MAX - i);
const PERCENT_PER_STEP = 20;

const stepText = (system: PercentSystem, n: number): string => {
  if (system === 'coc7') return tensText(n);
  if (n === 0) return t('tensNone');
  return `${n > 0 ? '+' : '−'}${Math.abs(n) * PERCENT_PER_STEP} %`;
};

/** Halbe und Dreivierteldeckung wirken gleich: ein Strafwürfel. */
const COC_COVER = COVER_CHOICES.filter((c) => c !== 'threeQuarters');

/** Umstände des nächsten Prozentangriffs: Bonus-/Strafwürfel bzw. ±20 %, Deckung. */
export function PercentSituation({ system }: { system: PercentSystem }) {
  const steps = useGame((s) => s.attackSteps);
  const cover = useGame((s) => s.attackCover);
  return (
    <>
      <select
        className="small cover-pick"
        data-testid="attack-steps"
        aria-label={t('percentSituation')}
        title={t('percentSituationHint')}
        value={steps}
        onChange={(e) => useGame.setState({ attackSteps: Number(e.target.value) })}
      >
        {STEPS.map((n) => (
          <option key={n} value={n}>
            {t('percentSituation')}: {stepText(system, n)}
          </option>
        ))}
      </select>
      {system === 'coc7' && (
        <select
          className="small cover-pick"
          data-testid="cover-pick"
          aria-label={t('coverLabel')}
          title={t('percentCoverHint')}
          value={cover === 'threeQuarters' ? 'half' : cover}
          onChange={(e) =>
            useGame.setState({ attackCover: COC_COVER.find((c) => c === e.target.value) ?? 'auto' })
          }
        >
          {COC_COVER.map((c) => (
            <option key={c} value={c}>
              {t(c === 'auto' ? 'coverAuto' : c === 'none' ? 'coverNone' : 'percentCover')}
            </option>
          ))}
        </select>
      )}
    </>
  );
}
