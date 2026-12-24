import { isSdScroll, sdScrollEntry, type Advantage, type SheetItem } from '@vtt/shared';
import { healField } from './heal';
import { send } from './socket';
import { useGame } from './store';

/** Shadowdark: Zauber per Zauberprobe wirken (der Server rechnet Bonus, SG und Folgen). */
export function castSpellCheck(
  as: string,
  item: string,
  o: { hidden?: boolean; advantage?: Advantage } = {},
): boolean {
  const state = useGame.getState();
  const { rollMode, setRollMode, selectedTokenIds, tokens, characters } = state;
  const sheet = characters[as] ?? characters[tokens[as]?.characterId ?? ''];
  const picked = selectedTokenIds.filter((id) => !!tokens[id]);
  const mode = o.advantage ?? rollMode;
  const found = sheet?.items.find((x) => x.name === item);
  // Eine Rolle heilt mit dem Zauber, den sie trägt.
  const source: SheetItem | undefined =
    sheet && found && isSdScroll(sheet, found) ? sdScrollEntry(found) : found;
  const sent = send({
    type: 'spell.check',
    as,
    item,
    ...(o.hidden ? { hidden: true } : {}),
    ...(mode !== 'normal' ? { advantage: mode } : {}),
    // Nur „Licht“ braucht ein Ziel; ohne Auswahl leuchtet die eigene Figur.
    ...(picked.length === 1 ? { targetId: picked[0] } : {}),
    ...healField(state, source),
  });
  if (sent && !o.advantage && rollMode !== 'normal') setRollMode('normal');
  return sent;
}

/** D&D 5e: Schriftrolle zu hohen Grades entziffern (Probe auf dem Server). */
export function readScroll(
  as: string,
  scroll: { item: string; spell: string },
  o: { hidden?: boolean; advantage?: Advantage } = {},
): boolean {
  const { rollMode, setRollMode } = useGame.getState();
  const mode = o.advantage ?? rollMode;
  const sent = send({
    type: 'scroll.read',
    as,
    ...scroll,
    ...(o.hidden ? { hidden: true } : {}),
    ...(mode !== 'normal' ? { advantage: mode } : {}),
  });
  if (sent && !o.advantage && rollMode !== 'normal') setRollMode('normal');
  return sent;
}
