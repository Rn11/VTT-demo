import type { Advantage } from '@vtt/shared';
import { send } from './socket';
import { useGame } from './store';

/** Shadowdark: Zauber per Zauberprobe wirken (der Server rechnet Bonus, SG und Folgen). */
export function castSpellCheck(
  as: string,
  item: string,
  o: { hidden?: boolean; advantage?: Advantage } = {},
): boolean {
  const { rollMode, setRollMode, selectedTokenIds, tokens } = useGame.getState();
  const picked = selectedTokenIds.filter((id) => !!tokens[id]);
  const mode = o.advantage ?? rollMode;
  const sent = send({
    type: 'spell.check',
    as,
    item,
    ...(o.hidden ? { hidden: true } : {}),
    ...(mode !== 'normal' ? { advantage: mode } : {}),
    // Nur „Licht“ braucht ein Ziel; ohne Auswahl leuchtet die eigene Figur.
    ...(picked.length === 1 ? { targetId: picked[0] } : {}),
  });
  if (sent && !o.advantage && rollMode !== 'normal') setRollMode('normal');
  return sent;
}
