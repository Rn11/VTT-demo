import { useShallow } from 'zustand/react/shallow';
import { LAIR_INITIATIVE, isSurprised, TURN_TIMER_SECONDS, type Combatant } from '@vtt/shared';
import { send } from '../lib/socket';
import { editionOf, editionText } from '../lib/edition';
import { useGame, type GameState } from '../lib/store';
import { clock } from '../lib/turnTimer';
import { t, type TextKey } from '../i18n';

/** Führt ein Spieler den Eintrag (über Charakter oder Figur)? */
function playerLed(s: GameState, c: Combatant): boolean {
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  const charId = c.characterId ?? tok?.characterId;
  return !!tok?.ownerPlayerId || !!(charId && s.characters[charId]?.ownerPlayerId);
}

/** Eine Seite (Spieler bzw. NSC) auf einmal überrascht setzen oder zurücknehmen. */
function SurpriseSide({ players, label }: { players: boolean; label: TextKey }) {
  const side = useGame(
    useShallow((s) => s.combat.combatants.filter((c) => !c.lair && playerLed(s, c) === players)),
  );
  const on = side.length > 0 && side.every(isSurprised);
  return (
    <button
      type="button"
      className={`small secondary${on ? ' active' : ''}`}
      aria-pressed={on}
      disabled={side.length === 0}
      onClick={() => send({ type: 'combat.surprise', ids: side.map((c) => c.id), on: !on })}
    >
      😲 {t(label)}
    </button>
  );
}

/** Spielleitung: Gruppeninitiative, Zug-Timer, Verzögern, Hort, Überraschung je Seite. */
export function CombatSettings() {
  const edition = useGame(editionOf);
  const groupNpcs = useGame((s) => !!s.combat.groupNpcs);
  const seconds = useGame((s) => s.combat.turnSeconds ?? 0);
  const delayTurns = useGame((s) => !!s.combat.delayTurns);
  const lair = useGame((s) => s.combat.combatants.some((c) => c.lair));
  return (
    <details className="combat-settings">
      <summary>{t('combatSettings')}</summary>
      <label className="check" title={t('combatGroupHint')}>
        <input
          type="checkbox"
          checked={groupNpcs}
          onChange={(e) => send({ type: 'combat.settings', groupNpcs: e.target.checked })}
        />{' '}
        {t('combatGroupNpcs')}
      </label>
      <label className="check" title={t('delayTurnsHint')}>
        <input
          type="checkbox"
          checked={delayTurns}
          onChange={(e) => send({ type: 'combat.settings', delayTurns: e.target.checked })}
        />{' '}
        {t('delayTurns')}
      </label>
      <label className="check" title={t('lairHint')}>
        <input
          type="checkbox"
          checked={lair}
          onChange={(e) => send({ type: 'combat.lair', on: e.target.checked, name: t('lairName') })}
        />{' '}
        {t('lairToggle', { n: LAIR_INITIATIVE })}
      </label>
      <label className="turn-timer-pick" title={t('turnTimerHint')}>
        <span>{t('turnTimer')}</span>
        <select
          value={seconds}
          onChange={(e) => send({ type: 'combat.settings', turnSeconds: Number(e.target.value) })}
        >
          {TURN_TIMER_SECONDS.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? t('turnTimerOff') : clock(n)}
            </option>
          ))}
        </select>
      </label>
      <div className="row wrap" title={t(editionText('surprisedHint', edition))}>
        <SurpriseSide players label="surprisePlayers" />
        <SurpriseSide players={false} label="surpriseNpcs" />
      </div>
    </details>
  );
}
