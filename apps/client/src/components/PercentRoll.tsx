import { useShallow } from 'zustand/react/shallow';
import {
  TENS_MAX,
  hasPercentOptions,
  percentOptions,
  type Message,
  type RollResult,
  type SuccessLevel,
} from '@vtt/shared';
import { actorId } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

/** Prozentwürfe (Call of Cthulhu, Delta Green): Bonuswürfel, Forcieren, Glück, Steigerung. */

export const SUCCESS_LEVEL: Record<SuccessLevel, { key: TextKey; cls: string }> = {
  extreme: { key: 'outcomeExtreme', cls: 'success' },
  hard: { key: 'outcomeHard', cls: 'success' },
  regular: { key: 'outcomeRegular', cls: 'success' },
  failure: { key: 'outcomeFailure', cls: 'failure' },
  fumble: { key: 'outcomeFumble', cls: 'failure' },
};

const TENS_CHOICES = Array.from({ length: 2 * TENS_MAX + 1 }, (_, i) => TENS_MAX - i);

export const tensText = (n: number): string =>
  n === 0 ? t('tensNone') : t(n > 0 ? 'tensBonus' : 'tensPenalty', { n: Math.abs(n) });

/** Auswahl 2 Bonus … 2 Strafe. */
export function TensSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <label className="inline small tens-select" title={t('tensHint')}>
      {t('tens')}
      <select
        value={value}
        data-testid="tens-select"
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {TENS_CHOICES.map((n) => (
          <option key={n} value={n}>
            {tensText(n)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Hinweis am Wurf: forciert bzw. Glück ausgegeben. */
export function PercentTag({ roll }: { roll: RollResult | null | undefined }) {
  const mark = roll?.percent;
  if (!mark?.pushed && !mark?.luck) return null;
  return (
    <span className="luck-tag" data-testid="percent-tag">
      {mark.pushed ? `⚠ ${t('percentPushed')}` : `🍀 ${t('percentLuckSpent', { n: mark.luck! })}`}
    </span>
  );
}

/** Wurf und Zielwert dieses Bogens an der Nachricht. */
function rollOf(m: Message, characterId: string): { roll: RollResult; target: number } | null {
  const entry = m.check?.targets.find((x) => x.characterId === characterId);
  const roll = m.check ? entry?.roll : m.roll;
  const target = m.check ? entry?.target : m.target;
  return roll && typeof target === 'number' ? { roll, target } : null;
}

/** Knöpfe am letzten Wurf: forcieren oder Glück ausgeben (Besitzer und SL). */
export function PercentActions({ m }: { m: Message }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const sheets = useGame(
    useShallow((s) => {
      const me = actorId(s.me);
      return (m.reroll ?? []).flatMap((id) => {
        const c = s.characters[id];
        return c && (isGm || (!!me && c.ownerPlayerId === me)) ? [c] : [];
      });
    }),
  );
  const offers = sheets.flatMap((c) => {
    const found = rollOf(m, c.id);
    const options = found && percentOptions(c, found.roll, found.target);
    return options && hasPercentOptions(options) ? [{ c, options }] : [];
  });
  return offers.map(({ c, options }) => {
    const ids = { messageId: m.id, characterId: c.id };
    return (
      <div key={c.id} className="luck-actions" data-testid="percent-actions">
        {(isGm || offers.length > 1) && <span className="small muted">{c.name}:</span>}
        {options.push && (
          <button
            type="button"
            className="small secondary"
            title={t('percentPushHint')}
            data-testid="percent-push"
            onClick={() => send({ type: 'percent.push', ...ids })}
          >
            ⚠ {t('percentPush')}
          </button>
        )}
        {options.luck.map(({ level, cost }) => (
          <button
            key={level}
            type="button"
            className="small secondary"
            title={t('percentLuckHint')}
            data-testid={`percent-luck-${level}`}
            onClick={() => send({ type: 'percent.luck', ...ids, level })}
          >
            🍀 {t('percentLuck', { level: t(SUCCESS_LEVEL[level].key), n: cost })}
          </button>
        ))}
      </div>
    );
  });
}

/** Steigerungshaken neben einer Fertigkeit. */
export function TickBox({
  name,
  checked,
  editable,
  onChange,
}: {
  name: string;
  checked: boolean;
  editable: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      className="tick-box"
      aria-label={t('tickLabel', { name })}
      title={t('tickHint')}
      checked={checked}
      disabled={!editable}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** SL: Steigerungsphase nach der Sitzung. */
export function ImproveButton() {
  return (
    <button
      type="button"
      className="secondary small"
      title={t('improvePhaseHint')}
      data-testid="improve-phase"
      onClick={() => window.confirm(t('improveConfirm')) && send({ type: 'percent.improve' })}
    >
      📈 {t('improvePhase')}
    </button>
  );
}
