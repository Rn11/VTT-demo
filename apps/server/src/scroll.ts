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
  type Combat,
  type Combatant,
  type Message,
  type SheetItem,
} from '@vtt/shared';
import { ActionError } from './actions';
import { saveCombat } from './combat';
import type { ConditionCtx } from './conditions';
import { throwDice } from './handDice';
import { getOne, toCharacter, editionOf } from './repo';
import { sheetOf, type CastCtx } from './sdMagic';

/**
 * Schriftrolle zu hohen Grades (D&D 5e): erst die Probe, dann wirkt sie wie jede andere. Gelungen
 * kostet sie nichts (die Aktion bezahlt das Wirken), misslungen Rolle und Aktion.
 */

type ReadMessage = Extract<ClientMessage, { type: 'scroll.read' }>;
/** Aktionen eines Teilnehmers, so weit Wirken sie verbraucht. */
type Spendings = Pick<
  Combatant,
  'action' | 'attacks' | 'bonus' | 'reaction' | 'surge' | 'hasteAction'
>;
/** Was der Fehlschlag im laufenden Zug gekostet hat. */
export interface PaidTurn {
  combatantId: string;
  round: number;
  currentId: string | null;
  before: Spendings;
  after: Spendings;
}
/** Was ein Wiederwurf braucht (nur Server): die verlorene Rolle und die bezahlte Aktion. */
export interface ScrollNote {
  item: string;
  spell: string;
  paid?: PaidTurn;
}

const spendings = ({
  action,
  attacks,
  bonus,
  reaction,
  surge,
  hasteAction,
}: Combatant): Spendings => ({ action, attacks, bonus, reaction, surge, hasteAction });
const same = (a: Spendings, b: Spendings): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Unterschied im Kampfstand durch die bezahlte Aktion. */
export function paidTurn(before: Combat, after: Combat): PaidTurn | undefined {
  for (const c of after.combatants) {
    const old = before.combatants.find((x) => x.id === c.id);
    if (!old || same(spendings(old), spendings(c))) continue;
    const { round, currentId } = after;
    return {
      combatantId: c.id,
      round,
      currentId,
      before: spendings(old),
      after: spendings(c),
    };
  }
  return undefined;
}

/** Aktion zurückgeben, solange der Zug läuft und seither nichts dazukam; null = zu spät. */
function refund(combat: Combat, paid: PaidTurn): Combat | null {
  const c = combat.combatants.find((x) => x.id === paid.combatantId);
  const still =
    c &&
    combat.active &&
    combat.round === paid.round &&
    combat.currentId === paid.currentId &&
    // Gespeichert fehlen leere Felder, der Vergleich als JSON sieht darüber hinweg.
    same(spendings(c), paid.after);
  if (!still) return null;
  const { action: _a, attacks: _n, bonus: _b, reaction: _r, ...bare } = c;
  const { surge: _s, hasteAction: _h, ...rest } = bare;
  return {
    ...combat,
    combatants: combat.combatants.map((x) => (x === c ? { ...rest, ...paid.before } : x)),
  };
}

export interface ScrollCtx extends Omit<CastCtx, 'noteFailure' | 'planAction'> {
  /** Aktion im Kampf prüfen; liefert das Abbuchen (und was es gekostet hat). */
  planCost: (as: string, cost: ActionCost) => () => PaidTurn | undefined;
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
  const it = findScroll(c, msg.item, msg.spell);
  const plan = it && scrollCheck(editionOf(ctx), c, it, msg.advantage);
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
  const paid = payAction();
  ctx.noteFailure(sent, c.id, {
    item: it.name,
    spell: spell.name,
    ...(paid ? { paid } : {}),
  });
}

/** Wiederwurf gelungen: Die verlorene Rolle ist wieder da und entziffert, die Aktion frei. */
export function rescueScroll(
  ctx: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'> & { combat: Combat },
  characterId: string,
  note: ScrollNote,
): void {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  const it = c?.items.find((x) => x.name === note.item && scrollSpell(x)?.name === note.spell);
  // Zeile seither gelöscht: nichts mehr zu retten.
  if (!c || !it) throw new ActionError('rerollGone');
  saveItem(ctx, c, it, markRead({ ...it, qty: it.qty + 1 }));
  const combat = note.paid && refund(ctx.combat, note.paid);
  if (combat) saveCombat(ctx.db, ctx.rooms, ctx.advId, combat);
}
