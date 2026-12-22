import { TOKEN_GROUP_MAX } from '@vtt/shared';
import { send } from './socket';
import { useGame } from './store';
import { dragGroup, type GroupMember, type Point } from './tokenGroup';

/** Kopierte Figuren (nur dieses Fenster): Verweise und Abstände, die Werte kopiert der Server. */
let copied: { group: GroupMember[]; size: number } | null = null;

/** Gibt es etwas einzufügen? */
export const hasCopied = (): boolean => copied !== null;

/** Auswahl merken; false = nichts ausgewählt. */
export function copyTokens(): boolean {
  const { selectedTokenId, selectedTokenIds, tokens } = useGame.getState();
  const lead = selectedTokenId ? tokens[selectedTokenId] : undefined;
  if (!lead) return false;
  const group = dragGroup(lead.id, selectedTokenIds, tokens, () => true);
  copied = { group: group.slice(0, TOKEN_GROUP_MAX), size: lead.size };
  return true;
}

/** Kopien einfügen; `place` liefert die (eingerastete) Stelle der ersten Figur. */
export function pasteTokens(sceneId: string, place: (size: number) => Point): boolean {
  if (!copied) return false;
  const at = place(copied.size);
  const copies = copied.group.map((m) => ({ id: m.id, x: at.x + m.ox, y: at.y + m.oy }));
  send({ type: 'token.paste', sceneId, copies });
  return true;
}
