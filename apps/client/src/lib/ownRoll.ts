import type { Message } from '@vtt/shared';
import { actorId } from './rights';
import { newMessage, type SfxView } from './sfxEvents';
import type { GameState } from './store';

type RollView = SfxView & Pick<GameState, 'me'>;

/** Angesagter Angriff, der noch auf die Verteidigung wartet. */
export const waitsForDefense = (m: Message): boolean =>
  !!(m.attack?.duel?.open || m.attack?.mb?.open);

const selfOf = (me: GameState['me']): string | null | undefined =>
  me && (me.role === 'gm' ? 'gm' : actorId(me));

/** Galt dieser Angriff einer Figur dieses Browsers? Er steht unter dem Namen des Angreifers. */
export function defendedByMe(me: GameState['me'], m: Message): boolean {
  const self = selfOf(me);
  return !!self && (m.attack?.duel?.owner === self || m.attack?.mb?.owner === self);
}

/**
 * Neuer Wurf, den dieser Browser gemacht hat (SL: jeder Wurf der Spielleitung), sonst null. Dazu
 * zählen der angesagte eigene Angriff und die eigene Abwehr.
 */
export function newOwnRoll(prev: RollView, next: RollView): Message | null {
  const m = newMessage(prev, next);
  const self = selfOf(next.me);
  if (!m || !self) return null;
  if (m.authorId === self && waitsForDefense(m)) return m;
  if (m.kind !== 'roll' || !m.roll) return null;
  return m.authorId === self || defendedByMe(next.me, m) ? m : null;
}

/** Mehrere Schüsse eines Angriffs stehen einzeln im Protokoll: alle bis zu `m`, sonst nur `m`. */
export function shotSeries(messages: readonly Message[], m: Message): Message[] {
  const last = m.attack?.duel?.fire;
  const end = messages.findIndex((x) => x.id === m.id);
  if (!last?.of || !last.shot || end < 0) return [m];
  const { of, shot } = last;
  const start = Math.max(0, end - shot + 1);
  const series = messages.slice(start, end + 1);
  const complete = series.every((x, i) => {
    const fire = x.attack?.duel?.fire;
    return x.authorId === m.authorId && x.text === m.text && fire?.of === of && fire.shot === i + 1;
  });
  return complete && series.length === shot ? series : [m];
}
