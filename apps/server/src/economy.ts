import {
  SPENT_ERROR,
  attacksPerAction,
  isDazed,
  isOnTurn,
  setSlot,
  slotSpent,
  spend,
  type ActionCost,
  type Character,
  type Combat,
  type Combatant,
  type EconomySlot,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toToken } from './repo';
import { ActionError } from './actions';
import { economyOf } from './buffs';

/**
 * Aktionsökonomie im Kampf (D&D 5e): Würfe, Spurt und Gelegenheitsangriffe verbrauchen
 * Aktion, Bonusaktion bzw. Reaktion des Sprechers. Spieler gesperrt, wenn verbraucht; SL darf.
 */

export interface EconomyCtx {
  db: Db;
  advId: string;
  combat: Combat;
  isGm: boolean;
}

/** Nur D&D-5e-Bögen kennen Aktion/Bonusaktion/Reaktion. */
const ECONOMY_TEMPLATE = 'dnd5e';

/** Bogen eines Teilnehmers (direkt oder über die Figur). */
export function combatantSheet(ctx: EconomyCtx, c: Combatant): Character | undefined {
  const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) : undefined;
  const charId = c.characterId ?? tok?.characterId;
  return (charId && getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId)) || undefined;
}

/** Kampfteilnehmer zum Sprecher (Charakter- oder Figuren-ID). */
export function speakerCombatant(ctx: EconomyCtx, speakerId: string): Combatant | undefined {
  const tok = getOne(ctx.db, 'tokens', toToken, speakerId, ctx.advId);
  const charId = tok ? tok.characterId : speakerId;
  const matching = ctx.combat.combatants.filter(
    (c) =>
      (charId !== null && c.characterId === charId) ||
      c.tokenId === speakerId ||
      (charId !== null &&
        c.tokenId !== null &&
        getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId)?.characterId === charId),
  );
  // Gleichartige NSC teilen sich einen Bogen: genannte Figur, sonst wer am Zug ist, sonst der erste.
  return (
    matching.find((c) => c.tokenId === speakerId) ??
    matching.find((c) => isOnTurn(ctx.combat, c)) ??
    matching[0]
  );
}

/** Hinterhältigen Angriff dieses Zugs zurückgeben. */
export const unsneaked = ({ sneaked: _s, ...c }: Combatant): Combatant => c;

/** Hinterhältiger Angriff, Spalten und Betäubender Schlag gehen in jedem Zug wieder, auch in fremden. */
export const newTurn = ({
  sneaked: _s,
  cleaved: _c,
  stunned: _t,
  savaged: _v,
  ...c
}: Combatant): Combatant => c;

const replace = (combat: Combat, next: Combatant): Combat => ({
  ...combat,
  combatants: combat.combatants.map((c) => (c.id === next.id ? next : c)),
});

/** Kosten für einen Teilnehmer anwenden; undefined = zählt nicht. Wirft für Spieler bei verbraucht. */
export function spendFor(
  ctx: EconomyCtx,
  c: Combatant,
  cost: ActionCost,
  sheet = combatantSheet(ctx, c),
): Combat | undefined {
  // Überrascht: keine Aktion und keine Reaktion, in jedem System (die SL darf).
  if (ctx.combat.active && c.surprised && !ctx.isGm)
    throw new ActionError('surprised', { name: c.name });
  if (!ctx.combat.active || sheet?.templateId !== ECONOMY_TEMPLATE) return undefined;
  const onTurn = isOnTurn(ctx.combat, c);
  const buffs = economyOf(ctx, c.tokenId ?? c.characterId);
  const res = spend(c, cost, attacksPerAction(sheet.values), onTurn, buffs);
  if (!res) return undefined;
  if (res.over && !ctx.isGm && isDazed(c) && !slotSpent(c, res.over, 1))
    throw new ActionError('dazedTurn', { name: c.name });
  if (res.over && !ctx.isGm) throw new ActionError(SPENT_ERROR[res.over], { name: c.name });
  return replace(ctx.combat, res.combatant);
}

/** Wurf des Sprechers prüfen; neuer Kampfstand (erst nach dem Wurf speichern) oder undefined. */
export function planSpend(
  ctx: EconomyCtx,
  speakerId: string | null | undefined,
  cost: ActionCost | undefined,
): Combat | undefined {
  if (!speakerId || !cost || !ctx.combat.active) return undefined;
  const c = speakerCombatant(ctx, speakerId);
  return c ? spendFor(ctx, c, cost) : undefined;
}

/** Kontingent von Hand setzen. */
export function setEconomy(combat: Combat, c: Combatant, slot: EconomySlot, used: boolean): Combat {
  return replace(combat, setSlot(c, slot, used));
}
