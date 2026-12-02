import { t } from '../../i18n';
import { useGame } from '../../lib/store';
import { Icon } from '../Icon';

/**
 * Zeigt der SL die angeklickte Figur mit einem Knopf zum Bearbeiten, solange der Reiter „Szene“
 * (dort steht das Figuren-Formular) nicht offen ist. Sonst wirkt der Klick auf eine Figur wirkungslos.
 */
export function SelectedTokenChip() {
  const name = useGame((s) =>
    s.me?.role === 'gm' && s.selectedTokenId ? s.tokens[s.selectedTokenId]?.name : undefined,
  );
  const tab = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  if (!name || tab === 'scene') return null;
  return (
    <div className="selected-token-chip" data-testid="selected-token-chip">
      <span className="grow">{name}</span>
      <button type="button" className="small" onClick={() => setTab('scene')}>
        <Icon name="pencil" /> {t('editToken')}
      </button>
    </div>
  );
}
