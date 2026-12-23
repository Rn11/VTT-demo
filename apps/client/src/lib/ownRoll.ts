import type { Message } from '@vtt/shared';
import { actorId } from './rights';
import { newRoll, type SfxView } from './sfxEvents';
import type { GameState } from './store';

type RollView = SfxView & Pick<GameState, 'me'>;

/** Neuer Wurf, den dieser Browser gemacht hat (SL: jeder Wurf der Spielleitung), sonst null. */
export function newOwnRoll(prev: RollView, next: RollView): Message | null {
  const m = newRoll(prev, next);
  if (!m?.roll || !next.me) return null;
  const author = next.me.role === 'gm' ? 'gm' : actorId(next.me);
  return m.authorId === author ? m : null;
}
