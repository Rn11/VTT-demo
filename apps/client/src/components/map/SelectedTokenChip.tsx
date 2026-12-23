import { t } from '../../i18n';
import { useSpectator } from '../../lib/rights';
import { useGame } from '../../lib/store';
import { undoMove } from '../../lib/undoMove';
import { HpQuick } from '../HpQuick';
import { HeightControl } from '../HeightControl';
import { TorchControl } from '../TorchControl';
import { TokenFloor } from '../Floors';
import { Icon } from '../Icon';
import { SearchControl } from './DoorPanel';
import { KnownFacts } from '../TokenKnowledge';

/**
 * Zeigt die angeklickte Figur. SL: Knopf zum Bearbeiten (solange der Reiter „Szene“ nicht offen ist),
 * darunter Schaden/Heilung für alle ausgewählten Figuren (Umschalt+Klick wählt mehrere).
 * Spieler: eigene Figur → LP ändern; fremde Figuren → Angriffs-/Zauberziele (Umschalt+Klick: mehrere).
 */
export function SelectedTokenChip() {
  const gm = useGame((s) => s.me?.role === 'gm');
  const tok = useGame((s) => (s.selectedTokenId ? s.tokens[s.selectedTokenId] : undefined));
  const myId = useGame((s) => s.me?.playerId ?? null);
  const more = useGame((s) => s.selectedTokenIds.length - 1);
  // Spieler: Namen aller ausgewählten fremden Figuren (Mehrfachziele).
  const targets = useGame((s) =>
    s.selectedTokenIds
      .map((id) => s.tokens[id])
      .filter((x) => !!x && x.ownerPlayerId !== myId)
      .map((x) => x!.name || '?')
      .join(', '),
  );
  const readOnly = useSpectator();
  const moves = useGame((s) => (s.selectedTokenId ? (s.moveCounts[s.selectedTokenId] ?? 0) : 0));
  const paused = useGame((s) => s.adventure?.paused === true);
  const tab = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  if (!tok || (gm && tab === 'scene')) return null;
  const name = tok.name || '?';
  const own = myId !== null && tok.ownerPlayerId === myId;
  return (
    <div className="selected-token-chip" data-testid="selected-token-chip">
      <div className="row">
        <span className="grow" title={t('hpSelectHint')}>
          {gm || own ? name : <>🎯 {t('attackTarget', { names: targets })}</>}
          {more > 0 && (gm || own) && (
            <span className="muted"> {t('selectedMore', { n: String(more) })}</span>
          )}
        </span>
        {(gm || (own && !paused && !readOnly)) && moves > 0 && !tok.locked && (
          <button
            type="button"
            className="small"
            title={t('undoMoveHint')}
            onClick={() => undoMove(tok.id)}
          >
            ↶ {t('undoMove')}
          </button>
        )}
        {gm && (
          <button type="button" className="small" onClick={() => setTab('scene')}>
            <Icon name="pencil" /> {t('editToken')}
          </button>
        )}
      </div>
      <KnownFacts token={tok} />
      <HpQuick />
      {(gm || (own && !tok.locked && !paused && !readOnly)) && (
        <HeightControl key={tok.id} token={tok} />
      )}
      {(gm || (own && !paused && !readOnly)) && <TorchControl token={tok} />}
      {own && !gm && !paused && !readOnly && <SearchControl tokenId={tok.id} />}
      {gm && <TokenFloor token={tok} />}
    </div>
  );
}
