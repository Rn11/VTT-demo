import { turnBegun, turnMembers, turnUnits } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t } from '../i18n';
import { isOwn } from '../lib/ownTurn';

/** Darf der laufende Zug nach hinten? Prüft nur, was hier sichtbar ist; der Server entscheidet. */
function canDelay(s: GameState): boolean {
  const { combat } = s;
  const cur = combat.combatants.find((c) => c.id === combat.currentId);
  if (!combat.active || !combat.delayTurns || !cur || cur.lair) return false;
  // Begleiter handeln immer direkt nach ihrem Charakter.
  if (cur.follows || (cur.characterId && s.characters[cur.characterId]?.companionOf)) return false;
  return s.me?.role === 'gm' || (isOwn(s, cur) && !turnMembers(combat).some(turnBegun));
}

/** Letzter sichtbarer Platz der Runde: dahinter gibt es nichts mehr. */
const isLast = ({ combat }: GameState): boolean =>
  !!turnUnits(combat.combatants)
    .at(-1)
    ?.some((c) => c.id === combat.currentId);

/** Hausregel: den eigenen Zug hinter den Nächsten schieben. */
export function DelayButton({ small = false }: { small?: boolean }) {
  const allowed = useGame(canDelay);
  const last = useGame(isLast);
  if (!allowed) return null;
  return (
    <button
      type="button"
      className={`secondary${small ? ' small' : ''}`}
      disabled={last}
      title={t('delayTurnHint')}
      onClick={() => send({ type: 'combat.delay' })}
    >
      ⤵ {t('delayTurn')}
    </button>
  );
}
