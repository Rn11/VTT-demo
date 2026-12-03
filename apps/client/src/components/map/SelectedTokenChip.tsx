import { t } from '../../i18n';
import { useGame } from '../../lib/store';
import { HpQuick } from '../HpQuick';
import { Icon } from '../Icon';

/**
 * Zeigt der SL die angeklickte Figur mit einem Knopf zum Bearbeiten, solange der Reiter „Szene“
 * (dort steht das Figuren-Formular) nicht offen ist. Sonst wirkt der Klick auf eine Figur wirkungslos.
 * Darunter: Schaden/Heilung für alle ausgewählten Figuren (Umschalt+Klick wählt mehrere).
 */
export function SelectedTokenChip() {
  const name = useGame((s) =>
    s.me?.role === 'gm' && s.selectedTokenId ? s.tokens[s.selectedTokenId]?.name : undefined,
  );
  const more = useGame((s) => s.selectedTokenIds.length - 1);
  const tab = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  if (!name || tab === 'scene') return null;
  return (
    <div className="selected-token-chip" data-testid="selected-token-chip">
      <div className="row">
        <span className="grow" title={t('hpSelectHint')}>
          {name}
          {more > 0 && <span className="muted"> {t('selectedMore', { n: String(more) })}</span>}
        </span>
        <button type="button" className="small" onClick={() => setTab('scene')}>
          <Icon name="pencil" /> {t('editToken')}
        </button>
      </div>
      <HpQuick />
    </div>
  );
}
