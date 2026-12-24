import {
  castingCost,
  checkOutcome,
  findScroll,
  markRead,
  scrollCheck,
  scrollSpell,
  spendScroll,
  type ActionCost,
  type Character,
  type ClientMessage,
  type Message,
  type SheetItem,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { throwDice } from './handDice';
import { getOne, toCharacter } from './repo';
import { sheetOf, type CastCtx } from './sdMagic';

/**
 * Schriftrolle zu hohen Grades (D&D 5e): erst die Probe, dann wirkt sie wie jede andere. Gelungen
 * kostet sie nichts (die Aktion bezahlt das Wirken), misslungen Rolle und Aktion.
 */

type ReadMessage = Extract<ClientMessage, { type: 'scroll.read' }>;
/** Was ein Wiederwurf braucht (nur Server): Name der verlorenen Rolle. */
export interface ScrollNote {
  item: string;
}

export interface ScrollCtx extends Omit<CastCtx, 'noteFailure' | 'planAction'> {
  /** Aktion im Kampf prüfen; liefert das Abbuchen. */
  planCost: (as: string, cost: ActionCost) => () => void;
  noteFailure: (m: Message, characterId: string, note: ScrollNote) => void;
}

function saveItem(
  ctx: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>,
  c: Character,
  old: SheetItem,
  next: SheetItem,
): void {
  const items = c.items.map((x) => (x === old ? next : x));
  ctx.db.prepare('UPDATE characters SET items = ? WHERE id = ?').run(JSON.stringify(items), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, items });
}

export function readScroll(ctx: ScrollCtx, msg: ReadMessage): void {
  const characterName = ctx.speaker(msg.as);
  const c = sheetOf(ctx, msg.as);
  const it = findScroll(c, msg.item);
  const plan = it && scrollCheck(c, it, msg.advantage);
  // Keine Rolle, keine Probe nötig oder schon entziffert.
  if (!plan) throw new ActionError('notFound', { what: 'spell' });
  const { spell, level, dc, expression } = plan;
  const payAction = ctx.planCost(msg.as, castingCost(spell.note));
  const roll = throwDice(ctx.hand, expression, ctx.rng);
  const outcome = checkOutcome(roll.total, dc, null);
  const ok = outcome === 'success';
  saveItem(ctx, c, it, ok ? markRead(it) : spendScroll(it));
  const sent = ctx.post({
    kind: 'chat',
    text: `Schriftrolle lesen: ${spell.name}`,
    roll: null,
    hidden: Boolean(msg.hidden),
    characterName,
    who: { speaker: msg.as },
    target: null,
    check: {
      templateId: c.templateId,
      field: 'scroll',
      dc,
      scroll: { name: spell.name, level },
      targets: [{ characterId: c.id, name: c.name, outcome, roll }],
    },
    sceneId: ctx.activeSceneId,
    about: msg.as,
  });
  if (ok) return;
  payAction();
  ctx.noteFailure(sent, c.id, { item: it.name });
}

/** Wiederwurf gelungen: Die verlorene Rolle ist wieder da und entziffert. */
export function rescueScroll(
  ctx: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>,
  characterId: string,
  note: ScrollNote,
): void {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  const it = c?.items.find((x) => x.name === note.item && scrollSpell(x));
  // Zeile seither gelöscht: nichts mehr zu retten.
  if (!c || !it) throw new ActionError('rerollGone');
  saveItem(ctx, c, it, markRead({ ...it, qty: it.qty + 1 }));
}
