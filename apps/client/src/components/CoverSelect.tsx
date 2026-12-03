import { COVER_CHOICES, type CoverChoice } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

const LABEL: Record<CoverChoice, TextKey> = {
  auto: 'coverAuto',
  none: 'coverNone',
  half: 'coverHalfOpt',
  threeQuarters: 'coverThreeQuartersOpt',
};

/** Deckung der Angriffsziele: automatisch aus Wänden oder von Hand. */
export function CoverSelect() {
  const cover = useGame((s) => s.attackCover);
  return (
    <select
      className="small cover-pick"
      data-testid="cover-pick"
      aria-label={t('coverLabel')}
      title={t('coverHint')}
      value={cover}
      onChange={(e) => useGame.setState({ attackCover: e.target.value as CoverChoice })}
    >
      {COVER_CHOICES.map((c) => (
        <option key={c} value={c}>
          {t(LABEL[c])}
        </option>
      ))}
    </select>
  );
}
