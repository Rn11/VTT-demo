import { type Character, type Message, type QuickRoll } from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { attackTargets } from './attack';
import { actorId, watching } from './rights';
import { send } from './socket';
import { useGame, type GameState } from './store';

/** Angriffe in Mörk Borg (der Server rechnet Werte, DR und Rüstung selbst). */

const needsTarget = (s: GameState, sheetId: string): boolean =>
  !s.characters[sheetId]?.ownerPlayerId;

/** Gegner brauchen genau ein Ziel, Spielercharaktere höchstens eines. */
function mbAttackReady(s: GameState, sheetId: string): boolean {
  const n = attackTargets(s, sheetId).length;
  return n === 1 || (n === 0 && !needsTarget(s, sheetId));
}

/** Was der Angriffsknopf gerade tut. */
export function mbAttackHint(s: GameState, sheetId: string): TextKey {
  if (!mbAttackReady(s, sheetId)) return 'percentOneTarget';
  return attackTargets(s, sheetId).length ? 'mbAttackHint' : 'mbAttackPlain';
}

/** Angriff auf genau ein Ziel; ohne Ziel würfeln Spieler einfach, Gegner brauchen eines. */
export function rollMbAttack(q: QuickRoll, sheetId: string, hidden: boolean): boolean {
  const s = useGame.getState();
  const [targetId] = attackTargets(s, sheetId);
  if (!mbAttackReady(s, sheetId)) {
    s.pushError(t('percentOneTarget'));
    return false;
  }
  if (!targetId)
    return send({
      type: 'dice.roll',
      expression: q.expression,
      label: q.label,
      as: sheetId,
      hidden,
      use: q.use,
    });
  return send({
    type: 'mb.attack',
    as: sheetId,
    label: q.label,
    targetId,
    hidden,
    ...(s.attackCover !== 'auto' ? { cover: s.attackCover } : {}),
  });
}

/** Beteiligte Bögen dieses Angriffs, für die dieser Browser entscheiden darf. */
export function mbOwnSheets(s: GameState, m: Message): Character[] {
  const mb = m.attack?.mb;
  if (!mb || !s.me || watching(s.me)) return [];
  const me = actorId(s.me);
  const isGm = s.me.role === 'gm';
  return [mb.attacker, mb.defender].flatMap((id) => {
    const c = id ? s.characters[id] : undefined;
    // Omen haben nur Spielercharaktere.
    return c?.ownerPlayerId && (isGm || c.ownerPlayerId === me) ? [c] : [];
  });
}

/** Ist das der letzte Angriff, an dem dieser Bogen beteiligt war (nur der lässt sich ändern)? */
export function isLatestAttack(messages: readonly Message[], m: Message, sheetId: string): boolean {
  const last = messages.findLast(({ attack }) => {
    const mb = attack?.mb;
    return !!mb && !mb.open && (mb.attacker === sheetId || mb.defender === sheetId);
  });
  return last?.id === m.id;
}
