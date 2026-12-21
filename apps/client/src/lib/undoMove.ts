import { send } from './socket';
import { useGame } from './store';

/** Zuletzt gemeinsam gezogene Figuren (nur dieses Fenster). */
let lastGroup: readonly string[] = [];

export function rememberMove(ids: readonly string[]): void {
  lastGroup = ids;
}

/**
 * Letzte Bewegung der Figur zurücknehmen; wurde sie zuletzt in einer Gruppe gezogen, die der
 * ganzen Gruppe. false = nichts zurückzunehmen.
 */
export function undoMove(id: string): boolean {
  const { moveCounts } = useGame.getState();
  const ids = lastGroup.includes(id) ? lastGroup : [id];
  const moved = ids.filter((x) => (moveCounts[x] ?? 0) > 0);
  if (moved.length) lastGroup = [];
  for (const x of moved) send({ type: 'token.undoMove', id: x });
  return moved.length > 0;
}
