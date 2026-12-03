import { t } from '../../i18n';
import { useGame } from '../../lib/store';
import { HpQuick } from '../HpQuick';
import { Icon } from '../Icon';

/**
 * Zeigt die angeklickte Figur. SL: Knopf zum Bearbeiten (solange der Reiter „Szene“ nicht offen ist),
 * darunter Schaden/Heilung für alle ausgewählten Figuren (Umschalt+Klick wählt mehrere).
 * Spieler: eigene Figur → LP ändern; fremde Figur → Angriffsziel für Schnellwürfe.
 */
export function SelectedTokenChip() {
  const gm = useGame((s) => s.me?.role === 'gm');
  const tok = useGame((s) => (s.selectedTokenId ? s.tokens[s.selectedTokenId] : undefined));
  const myId = useGame((s) => s.me?.playerId ?? null);
  const more = useGame((s) => s.selectedTokenIds.length - 1);
  const tab = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  if (!tok || (gm && tab === 'scene')) return null;
  const name = tok.name || '?';
  const own = myId !== null && tok.ownerPlayerId === myId;
  return (
    <div className="selected-token-chip" data-testid="selected-token-chip">
      <div className="row">
        <span className="grow" title={gm ? t('hpSelectHint') : undefined}>
          {gm || own ? name : <>🎯 {t('attackTarget', { names: name })}</>}
          {more > 0 && <span className="muted"> {t('selectedMore', { n: String(more) })}</span>}
        </span>
        {gm && (
          <button type="button" className="small" onClick={() => setTab('scene')}>
            <Icon name="pencil" /> {t('editToken')}
          </button>
        )}
      </div>
      <HpQuick />
    </div>
  );
}
