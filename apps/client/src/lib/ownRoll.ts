import type { Message } from '@vtt/shared';
import { actorId } from './rights';
import { newRoll, type SfxView } from './sfxEvents';
import type { GameState } from './store';

type RollView = SfxView & Pick<GameState, 'me'>;

/**
 * Neuer Wurf, den dieser Browser gemacht hat (SL: jeder Wurf der Spielleitung), sonst null.
 * Mörk Borg: Der Abwehrwurf steht unter dem Namen des Angreifers, gehört aber dem Verteidiger.
 */
export function newOwnRoll(prev: RollView, next: RollView): Message | null {
  const m = newRoll(prev, next);
  if (!m?.roll || !next.me) return null;
  const author = next.me.role === 'gm' ? 'gm' : actorId(next.me);
  const defended = !!author && m.attack?.mb?.owner === author;
  return m.authorId === author || defended ? m : null;
}
