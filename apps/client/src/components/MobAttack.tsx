import { useShallow } from 'zustand/react/shallow';
import { isMobRoll, turnMembers, type QuickRoll } from '@vtt/shared';
import { send } from '../lib/socket';
import { attackTargets } from '../lib/attack';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

interface Props {
  rolls: readonly QuickRoll[];
  /** Folge des Mehrfachangriffs (Namen der Würfe). */
  plan: readonly string[];
  /** Alle verdeckt; im Kampf Verdeckte würfeln immer verdeckt. */
  hidden: boolean | null;
}

/** Spielleitung: Die ganze Gruppe am Zug greift mit einem Klick an. */
export function MobAttack({ rolls, plan, hidden }: Props) {
  const members = useGame(useShallow((s) => turnMembers(s.combat)));
  const targets = useGame(
    useShallow((s) => {
      const own = new Set(turnMembers(s.combat).map((c) => c.tokenId));
      return attackTargets(s, null).filter((id) => !own.has(id));
    }),
  );
  const cover = useGame((s) => s.attackCover);
  const n = members.length;
  const labels = rolls.filter((_, i) => isMobRoll(rolls, i)).map((q) => q.label);
  if (n < 2 || !labels.length) return null;
  const button = (text: string, chosen: string[]) => (
    <button
      key={text}
      type="button"
      className={`small ${targets.length ? '' : 'secondary'}`}
      disabled={!targets.length}
      title={t(targets.length ? 'mobAllHint' : 'mobPick', { n })}
      aria-label={t('mobButton', { n, label: text })}
      onClick={() =>
        send({
          type: 'mob.attack',
          labels: chosen,
          targetIds: targets,
          ...(hidden === null ? {} : { hidden }),
          ...(cover === 'auto' ? {} : { cover }),
        })
      }
    >
      <Icon name="swords" /> {text}
    </button>
  );
  const multi = plan.length > 1 && plan.every((label) => labels.includes(label));
  return (
    <div
      className="monster-dice mob-attack"
      role="group"
      aria-label={t('mobAll', { n })}
      title={targets.length ? undefined : t('mobPick', { n })}
      data-testid="mob-attack"
    >
      <span className="muted small">{t('mobAll', { n })}</span>
      {multi && button(`${t('multiattack')} ×${plan.length}`, [...plan])}
      {[...new Set(labels)].map((label) => button(label, [label]))}
    </div>
  );
}
