import type { Message } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { openHeals } from '../lib/heal';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { HealShare } from './HealShare';

const num = (n: number) => n.toLocaleString(lang);

/** Heilender Wurf im Protokoll: Ziele und Knöpfe, die Punkte gutzuschreiben. */
export function HealLog({ m }: { m: Message }) {
  const open = useGame(useShallow((s) => openHeals(s, m)));
  const targets = m.heal?.targets ?? [];
  if (!targets.length || !m.roll) return null;
  if (m.heal?.pool) return <HealShare m={m} open={open} />;
  const amount = m.roll.total;
  const apply = (tokenIds: string[]) => send({ type: 'heal.apply', messageId: m.id, tokenIds });
  return (
    <div className="heal-log" data-testid="heal-log">
      <ul className="attack-targets">
        {targets.map((x) => (
          <li key={x.tokenId}>
            💚 {x.name}{' '}
            {x.far && (
              <span className="muted" data-testid="heal-far" title={t('healFarHint')}>
                ⚠ {t('healFar', { dist: num(x.far.dist), max: num(x.far.max) })}{' '}
              </span>
            )}
            {x.done && (
              <span className="outcome success" data-testid="heal-done">
                ✓ {t('healApplied')}
              </span>
            )}
            {open.includes(x.tokenId) && (
              <button
                type="button"
                className="small"
                data-testid="heal-apply"
                title={t('healApplyHint', { name: x.name, n: amount })}
                onClick={() => apply([x.tokenId])}
              >
                {t('healApply', { n: amount })}
              </button>
            )}
          </li>
        ))}
      </ul>
      {open.length > 1 && (
        <button
          type="button"
          className="small"
          data-testid="heal-apply-all"
          onClick={() => apply(open)}
        >
          {t('healApplyAll', { n: amount })}
        </button>
      )}
    </div>
  );
}
