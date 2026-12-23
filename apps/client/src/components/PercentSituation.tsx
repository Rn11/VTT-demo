import {
  COVER_CHOICES,
  FIRE_MODES,
  TENS_MAX,
  type FireMode,
  type PercentSystem,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { tensText } from './PercentRoll';

const STEPS = Array.from({ length: 2 * TENS_MAX + 1 }, (_, i) => TENS_MAX - i);
const PERCENT_PER_STEP = 20;

const stepText = (system: PercentSystem, n: number): string => {
  if (system === 'coc7') return tensText(n);
  if (n === 0) return t('tensNone');
  return `${n > 0 ? '+' : '−'}${Math.abs(n) * PERCENT_PER_STEP} %`;
};

export const FIRE_LABEL: Record<FireMode, TextKey> = {
  double: 'fireDouble',
  triple: 'fireTriple',
  burst: 'fireBurst',
  longBurst: 'fireLongBurst',
  auto: 'fireAuto',
  auto2: 'fireAuto2',
  auto3: 'fireAuto3',
};

/** Halbe und Dreivierteldeckung wirken gleich: ein Strafwürfel. */
const COC_COVER = COVER_CHOICES.filter((c) => c !== 'threeQuarters');

/** Umstände des nächsten Prozentangriffs: Bonus-/Strafwürfel bzw. ±20 %, Deckung. */
export function PercentSituation({
  system,
  fire = [],
}: {
  system: PercentSystem;
  /** Feuerarten der Waffen, um die es geht. */
  fire?: readonly FireMode[];
}) {
  const mode = useGame((s) => s.attackFire);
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
      {fire.length > 0 && (
        <select
          className="small cover-pick"
          data-testid="fire-pick"
          aria-label={t('fireLabel')}
          title={t(system === 'coc7' ? 'fireHintCoc' : 'fireHintDg')}
          value={mode && fire.includes(mode) ? mode : ''}
          onChange={(e) =>
            useGame.setState({ attackFire: FIRE_MODES.find((m) => m === e.target.value) ?? null })
          }
        >
          <option value="">{t('fireSingle')}</option>
          {FIRE_MODES.filter((m) => fire.includes(m)).map((m) => (
            <option key={m} value={m}>
              {t(FIRE_LABEL[m])}
            </option>
          ))}
        </select>
      )}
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
