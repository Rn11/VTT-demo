import { useRef, useState } from 'react';
import { t } from '../../i18n';
import { carrierOf } from '@vtt/shared';
import { sendMount } from '../../lib/carry';
import { usePanelHeight } from '../../lib/panelHeight';
import { useNarrow } from '../../lib/narrow';
import { useSpectator } from '../../lib/rights';
import { shownSceneId, useGame } from '../../lib/store';
import { groupSummary } from '../../lib/mapGroup';
import { countThings, liveThings } from '../../lib/mapThings';
import { mapSelection } from '../../lib/tokenClipboard';
import { useMapless } from '../../lib/zones';
import { undoMove } from '../../lib/undoMove';
import { EffectChips } from '../Effects';
import { HpQuick, hpTargets } from '../HpQuick';
import { HeightControl } from '../HeightControl';
import { TorchControl } from '../TorchControl';
import { TokenFloor } from '../Floors';
import { Icon } from '../Icon';
import { DisarmControl, SearchControl } from './DoorPanel';
import { KnownFacts } from '../TokenKnowledge';

/** Ohne angezeigte Figur: was die SL an Objekten und Lichtern ausgewählt hat. */
function ThingsChip() {
  // Die Zusammenfassung ist Text: neu gezeichnet wird nur, wenn sie sich ändert.
  const summary = useGame(() => groupSummary(mapSelection()));
  return (
    <div className="selected-token-chip" data-testid="things-chip" title={t('pickedHint')}>
      <div className="row">
        <span className="grow">{summary}</span>
      </div>
    </div>
  );
}

/**
 * Zeigt die angeklickte Figur. SL: Knopf zum Bearbeiten (solange der Reiter „Szene“ nicht offen ist),
 * darunter Schaden/Heilung für alle ausgewählten Figuren (Umschalt+Klick wählt mehrere).
 * Spieler: eigene Figur → LP ändern; fremde Figuren → Angriffs-/Zauberziele (Umschalt+Klick: mehrere).
 * Handy: nur eine Zeile, der Rest klappt auf und bleibt beim Wechsel der Figur offen.
 */
export function SelectedTokenChip() {
  const gm = useGame((s) => s.me?.role === 'gm');
  const tok = useGame((s) => (s.selectedTokenId ? s.tokens[s.selectedTokenId] : undefined));
  const myId = useGame((s) => s.me?.playerId ?? null);
  const things = useGame((s) => countThings(liveThings(s.picks, s.scenes[shownSceneId(s) ?? ''])));
  const more = useGame((s) => s.selectedTokenIds.length - 1) + things;
  // Spieler: Namen aller ausgewählten fremden Figuren (Mehrfachziele).
  const targets = useGame((s) =>
    s.selectedTokenIds
      .map((id) => s.tokens[id])
      .filter((x) => !!x && x.ownerPlayerId !== myId)
      .map((x) => x!.name || '?')
      .join(', '),
  );
  const carrier = useGame((s) => {
    const sel = s.selectedTokenId ? s.tokens[s.selectedTokenId] : undefined;
    return sel && carrierOf(sel, (id) => s.tokens[id]);
  });
  const readOnly = useSpectator();
  const moves = useGame((s) => (s.selectedTokenId ? (s.moveCounts[s.selectedTokenId] ?? 0) : 0));
  const paused = useGame((s) => s.adventure?.paused === true);
  const tab = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  const hasHpTargets = useGame((s) => hpTargets(s).length > 0);
  const narrow = useNarrow();
  const mapless = useMapless();
  const [open, setOpen] = useState(false);
  const shown = !!tok && !(gm && tab === 'scene');
  const ref = useRef<HTMLDivElement>(null);
  usePanelHeight(ref, '--chip-height', '.map', shown);
  if (!shown) return things > 0 ? <ThingsChip /> : null;
  const name = tok.name || '?';
  const own = myId !== null && tok.ownerPlayerId === myId;
  const mayAct = gm || (own && !paused && !readOnly);
  const expandable = narrow && (mayAct || hasHpTargets || !!tok.effects?.length);
  const showTools = !expandable || open;
  const undo = mayAct && moves > 0 && !tok.locked && (
    <button
      type="button"
      className="small"
      title={t('undoMoveHint')}
      onClick={() => undoMove(tok.id)}
    >
      ↶ {t('undoMove')}
    </button>
  );
  const mounted = carrier && (
    <div className="row" data-testid="token-carrier">
      <span className="grow muted">{t('tokenCarriedBy', { name: carrier.name || '?' })}</span>
      {mayAct && (gm || !tok.locked) && (
        <button type="button" className="small" onClick={() => sendMount([tok.id], null)}>
          <Icon name="horseshoe" size={14} /> {t('mapMenuDismount')}
        </button>
      )}
    </div>
  );
  const shape = narrow ? ` compact${open ? ' open' : ''}` : '';
  return (
    <div ref={ref} className={`selected-token-chip${shape}`} data-testid="selected-token-chip">
      <div className="row">
        <span className="grow" title={t('hpSelectHint')}>
          {gm || own ? name : <>🎯 {t('attackTarget', { names: targets })}</>}
          {more > 0 && (gm || own) && (
            <span className="muted"> {t('selectedMore', { n: String(more) })}</span>
          )}
        </span>
        {!narrow && undo}
        {gm && (
          <button
            type="button"
            className="small"
            aria-label={t('editToken')}
            title={t('editToken')}
            onClick={() => setTab('scene')}
          >
            <Icon name="pencil" />
            {!narrow && ` ${t('editToken')}`}
          </button>
        )}
        {expandable && (
          <button
            type="button"
            className="small"
            aria-expanded={open}
            aria-label={t('tokenTools')}
            title={t('tokenTools')}
            data-testid="token-tools-toggle"
            onClick={() => setOpen(!open)}
          >
            {open ? '▾' : '▴'}
          </button>
        )}
      </div>
      <KnownFacts token={tok} />
      {showTools && !!tok.effects?.length && (
        <ul className="effects">
          <EffectChips token={tok} />
        </ul>
      )}
      {(!narrow || showTools) && mounted}
      {showTools && (
        <div className="token-tools">
          {narrow && undo}
          <HpQuick />
          {mayAct && (gm || (!tok.locked && !tok.carrier)) && (
            <HeightControl key={tok.id} token={tok} />
          )}
          {mayAct && <TorchControl token={tok} />}
          {mayAct && !gm && !mapless && <SearchControl tokenId={tok.id} />}
          {mayAct && !gm && !mapless && <DisarmControl token={tok} />}
          {gm && <TokenFloor token={tok} />}
        </div>
      )}
    </div>
  );
}
