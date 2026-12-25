import { SLOT_TURN_KEY, fieldNumber, rulesOf, slotKey, type Character } from '@vtt/shared';
import { ActionError } from './actions';
import type { Db } from './db';
import { editionOf, turnIdOf } from './repo';
import type { Viewer } from './visibility';

/**
 * Regelstand 2024: höchstens ein Zauber mit Zauberplatz je Zug, auch auf fremden Zügen (Reaktion).
 * Liefert die Bogenwerte nach dem Abbuchen samt Vermerk des Zugs; die Spielleitung darf mehr.
 */
export function markSlotTurn(
  ctx: { db: Db; advId: string; viewer: Viewer },
  c: Pick<Character, 'name' | 'values'>,
  spent: Character['values'],
): Character['values'] {
  if (!rulesOf(editionOf(ctx)).oneSlotPerTurn) return spent;
  const turnId = turnIdOf(ctx);
  if (!turnId) return spent;
  if (c.values[SLOT_TURN_KEY] === turnId && ctx.viewer.role !== 'gm')
    throw new ActionError('slotThisTurn', { name: c.name });
  return { ...spent, [SLOT_TURN_KEY]: turnId };
}

/** Der Zauber kam nicht zustande: Platz zurück, und der Zug hat wieder einen frei. */
export function withSlotBack(
  ctx: { db: Db; advId: string },
  values: Character['values'],
  level: number,
): Character['values'] {
  const key = slotKey(level);
  const { [SLOT_TURN_KEY]: turn, ...rest } = values;
  const kept: Character['values'] =
    turn === undefined || turn === turnIdOf(ctx) ? {} : { [SLOT_TURN_KEY]: turn };
  return { ...rest, ...kept, [key]: (fieldNumber(values[key]) ?? 0) + 1 };
}
