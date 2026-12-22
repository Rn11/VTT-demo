import type { Reinforcement } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { entryName, findCompendiumEntry } from '../lib/compendium';
import { t } from '../i18n';

function Row({ r }: { r: Reinforcement }) {
  const entry = findCompendiumEntry(r.group.entryId);
  const name = `${entry ? entryName(entry) : t('encounterMissing')} ×${r.group.count}`;
  const act = (action: 'now' | 'cancel') => send({ type: 'encounter.reinforce', id: r.id, action });
  return (
    <li className="row">
      <span className="badge">{t('combatRound', { n: r.round })}</span>
      <span className="grow">{name}</span>
      <button
        type="button"
        className="small secondary"
        title={t('reinforceNowHint')}
        aria-label={`${t('reinforceNow')}: ${name}`}
        onClick={() => act('now')}
      >
        {t('reinforceNow')}
      </button>
      <button
        type="button"
        className="icon"
        title={t('reinforceCancel')}
        aria-label={`${t('reinforceCancel')}: ${name}`}
        onClick={() => act('cancel')}
      >
        ✕
      </button>
    </li>
  );
}

/** Spielleitung: Verstärkung, die im laufenden Kampf noch aussteht. */
export function Reinforcements() {
  const list = useGame((s) => s.combat.reinforcements);
  // Eigene Monster können umbenannt werden: dann neu zeichnen.
  useGame((s) => s.compendium);
  if (!list?.length) return null;
  return (
    <section className="reinforcements" aria-label={t('reinforcements')} data-testid="reinforce">
      <strong>{t('reinforcements')}</strong>
      <ul>
        {list.map((r) => (
          <Row key={r.id} r={r} />
        ))}
      </ul>
    </section>
  );
}
