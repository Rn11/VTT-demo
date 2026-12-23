import {
  characterQuickRolls,
  type AttackDuel,
  type Character,
  type Message,
  type QuickRoll,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { attackTargets } from './attack';
import { actorId, watching } from './rights';
import { send } from './socket';
import { useGame, type GameState } from './store';

/** Prozentangriffe (Call of Cthulhu, Delta Green): ansagen und verteidigen. */

/** Umstände gelten für einen Angriff; lehnt der Server ihn ab, bleiben sie für den nächsten Versuch. */
function resetWhenAccepted(before: GameState): void {
  const off = useGame.subscribe((s) => {
    const accepted = s.messages !== before.messages && !!s.messages.at(-1)?.attack?.duel;
    if (!accepted && s.errors === before.errors) return;
    off();
    if (accepted) useGame.setState({ attackSteps: 0, attackFire: null });
  });
}

/**
 * Angriff `q` des Bogens `sheetId`: mit genau einem Ziel als Kampfhandlung, ohne Ziel als
 * einfache Probe gegen die Fertigkeit.
 */
export function rollPercentAttack(q: QuickRoll, sheetId: string, hidden: boolean): boolean {
  const s = useGame.getState();
  const targets = attackTargets(s, sheetId);
  if (targets.length > 1) {
    s.pushError(t('percentOneTarget'));
    return false;
  }
  const [targetId] = targets;
  if (!targetId)
    return send({
      type: 'dice.roll',
      expression: q.expression,
      label: q.label,
      as: sheetId,
      hidden,
      target: q.percent?.value,
      use: q.use,
    });
  const { attackSteps, attackCover, attackFire } = s;
  // Die Auswahl gilt für die Waffe, die so schießen kann; alle anderen schießen einmal.
  const fire = attackFire && q.percent?.fire?.includes(attackFire) ? attackFire : null;
  const sent = send({
    type: 'percent.attack',
    as: sheetId,
    label: q.label,
    targetId,
    hidden,
    ...(attackSteps ? { tens: attackSteps } : {}),
    ...(fire ? { fire } : {}),
    ...(attackCover !== 'auto' ? { cover: attackCover } : {}),
  });
  if (sent && (attackSteps || fire)) resetWhenAccepted(s);
  return sent;
}

/** Offener Angriff, gegen den dieser Browser die Verteidigung wählen darf: die Zielfigur. */
export function defending(s: GameState, m: Message): { sheet: Character | null } | null {
  const open = [m.attack?.duel, m.attack?.mb].find((x) => x?.open);
  const target = open && s.tokens[m.attack?.targets[0]?.tokenId ?? ''];
  if (!target || !s.me || watching(s.me)) return null;
  const sheet = s.characters[open?.defender ?? ''] ?? null;
  if (s.me.role === 'gm') return { sheet };
  const me = actorId(s.me);
  return me && (target.ownerPlayerId === me || sheet?.ownerPlayerId === me) ? { sheet } : null;
}

/** Nahkampfangriffe zum Zurückschlagen. */
export const counterAttacks = (sheet: Character | null): string[] =>
  sheet ? characterQuickRolls(sheet).flatMap((q) => (q.percent?.melee ? [q.label] : [])) : [];

const COC_LEVEL: readonly TextKey[] = [
  'outcomeFailure',
  'outcomeRegular',
  'outcomeHard',
  'outcomeExtreme',
  'outcomeCritical',
];

/** Erfolgsgrad als Text. */
export const levelKey = (level: NonNullable<AttackDuel['level']>): TextKey => COC_LEVEL[level]!;
