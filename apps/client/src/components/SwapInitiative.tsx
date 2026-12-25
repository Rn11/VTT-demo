import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { holdsFeat, rulesOf, type Combatant } from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { isOwn } from '../lib/ownTurn';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t } from '../i18n';

/** Prüft nur, was hier sichtbar ist; der Server entscheidet. */
function maySwap(s: GameState, c: Combatant): boolean {
  const sheet = c.characterId ? s.characters[c.characterId] : undefined;
  if (s.combat.active || c.initiative === null || c.swapped || !sheet) return false;
  if (!rulesOf(editionOf(s)).initiativeSwap || !holdsFeat(sheet.values, 'alert')) return false;
  return s.me?.role === 'gm' || isOwn(s, c);
}

const isParty = (s: GameState, c: Combatant): boolean => {
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  const sheet = c.characterId ? s.characters[c.characterId] : undefined;
  return !!tok?.ownerPlayerId || !!sheet?.ownerPlayerId || tok?.stance === 'friend';
};

/** Wachsam (2024): vor Kampfbeginn die Initiative mit einem Verbündeten tauschen. */
export function SwapInitiative({ c }: { c: Combatant }) {
  const allowed = useGame((s) => maySwap(s, c));
  const allies = useGame(
    useShallow((s) =>
      allowed
        ? s.combat.combatants.filter(
            (x) =>
              x.id !== c.id &&
              x.initiative !== null &&
              !x.group &&
              !x.follows &&
              !x.lair &&
              isParty(s, x) === isParty(s, c),
          )
        : [],
    ),
  );
  const [picked, setPicked] = useState('');
  const ally = allies.find((x) => x.id === picked) ?? allies[0];
  if (!ally) return null;
  return (
    <span className="caster-row" data-testid="swap-initiative">
      <select
        value={ally.id}
        aria-label={t('swapInitWith')}
        onChange={(e) => setPicked(e.target.value)}
      >
        {allies.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name} ({x.initiative})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="small secondary"
        title={t('swapInitHint')}
        onClick={() => send({ type: 'combat.swap', id: c.id, withId: ally.id })}
      >
        ⇅ {t('swapInit')}
      </button>
    </span>
  );
}
