import { formatAttackRange, parseAttackRange, type AttackRange } from '@vtt/shared';
import { lang, t } from '../i18n';

interface Props {
  range: AttackRange | undefined;
  label: string;
  editable: boolean;
  onChange: (range: AttackRange | undefined) => void;
}

/** Reichweite eines Angriffs-Schnellwurfs als Text („Nahkampf 1,5 m“, „Fernkampf 24/96 m“). */
export function QuickRange({ range, label, editable, onChange }: Props) {
  const text = formatAttackRange(range, lang);
  if (!editable && !text) return null;
  return (
    <div className="row custom-field">
      <input
        aria-label={`${t('quickRange')}: ${label}`}
        data-testid="quick-range"
        title={t('quickRangeHint')}
        placeholder={t('quickRange')}
        defaultValue={text}
        disabled={!editable}
        maxLength={80}
        onBlur={(e) => {
          if (e.target.value.trim() === text) return;
          onChange(parseAttackRange(e.target.value));
        }}
      />
    </div>
  );
}
