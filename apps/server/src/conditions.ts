import {
  consumeStagger,
  isStaggered,
  saveExpression,
  rollDice,
  turnMembers,
  type Combat,
  type CombatEffect,
  type Combatant,
  type Condition,
  type Message,
  type Rng,
  type SaveResult,
} from '@vtt/shared';
import { withEffects } from './effects';
import { traitEdge } from './traits';
import { newId, type Db } from './db';
import { getAdventure, getOne, toCharacter, toToken, editionOf } from './repo';
import { linkedTokens } from './hplink';
import { auraSaveTerm } from './areas';
import type { Rooms } from './rooms';
import type { NewMessage } from './actions';

/**
 * Zustände aus Zaubern: Misslungene Rettung setzt den Zustand an der Figur (und am verknüpften
 * Bogen) und trägt im Kampf einen Effekt mit Rundendauer ein. Am Zugende wiederholt das Ziel
 * die Rettung; Erfolg oder Ablauf entfernt den Zustand wieder.
 */

export interface ConditionCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  /** undefined = stumm (nichts gemeldet). */
  post: (m: NewMessage) => Message | undefined;
}

const toggled = (list: readonly Condition[], condition: Condition, on: boolean): Condition[] =>
  on ? [...new Set([...list, condition])] : list.filter((c) => c !== condition);

/** Zustand an einer Figur setzen oder entfernen; läuft über den Bogen in alle verknüpften Figuren. */
export function setTokenCondition(
  ctx: ConditionCtx,
  tokenId: string,
  condition: Condition,
  on: boolean,
): void {
  const { db, rooms, advId } = ctx;
  const tok = getOne(db, 'tokens', toToken, tokenId, advId);
  if (!tok) return;
  if (tok.characterId) {
    setSheetCondition(ctx, tok.characterId, condition, on);
    return;
  }
  const next = toggled(tok.conditions, condition, on);
  if (next.length === tok.conditions.length) return;
  db.prepare('UPDATE tokens SET conditions = ? WHERE id = ?').run(JSON.stringify(next), tok.id);
  rooms.broadcastEntity(advId, 'token', { ...tok, conditions: next });
}

/** Zustand an einem Bogen und allen verknüpften Figuren setzen oder entfernen. */
export function setSheetCondition(
  ctx: ConditionCtx,
  characterId: string,
  condition: Condition,
  on: boolean,
): void {
  const { db, rooms, advId } = ctx;
  const ch = getOne(db, 'characters', toCharacter, characterId, advId);
  if (!ch) return;
  const next = toggled(ch.conditions, condition, on);
  const json = JSON.stringify(next);
  db.prepare('UPDATE characters SET conditions = ? WHERE id = ?').run(json, ch.id);
  rooms.broadcastEntity(advId, 'character', { ...ch, conditions: next });
  for (const t of linkedTokens(db, advId, ch.id)) {
    db.prepare('UPDATE tokens SET conditions = ? WHERE id = ?').run(json, t.id);
    rooms.broadcastEntity(advId, 'token', { ...t, conditions: next });
  }
}

/** Kampfeintrag zu einer Figur (direkt oder über denselben Bogen). */
function combatantOf(ctx: ConditionCtx, combat: Combat, tokenId: string): Combatant | undefined {
  const direct = combat.combatants.find((c) => c.tokenId === tokenId);
  if (direct) return direct;
  const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  return tok?.characterId
    ? combat.combatants.find((c) => c.characterId === tok.characterId)
    : undefined;
}

/**
 * Misslungene Rettungswürfe: Zustand setzen, im laufenden Kampf mit Dauer als Effekt eintragen
 * (ein gleicher Zustand desselben Zaubers wird ersetzt). Gibt den neuen Kampfstand zurück.
 */
export function applyFailedSaves(
  ctx: ConditionCtx,
  combat: Combat,
  save: Pick<SaveResult, 'condition' | 'rounds' | 'until' | 'fragile' | 'cause' | 'daze'> &
    Partial<Pick<SaveResult, 'repeat' | 'ability' | 'dc' | 'magic'>>,
  label: string,
  failedTokenIds: readonly string[],
): Combat {
  const condition = save.condition;
  if (!condition) return combat;
  let next = combat;
  for (const tokenId of failedTokenIds) {
    setTokenCondition(ctx, tokenId, condition, true);
    if (!combat.active || !save.rounds) continue;
    const c = combatantOf(ctx, next, tokenId);
    if (!c) continue;
    const effect: CombatEffect = {
      id: newId(),
      name: label.slice(0, 60),
      rounds: save.rounds,
      condition,
      ...(save.repeat && save.ability && save.dc
        ? {
            save: {
              ability: save.ability,
              dc: save.dc,
              ...(save.magic ? { magic: true as const } : {}),
            },
          }
        : {}),
      ...(save.until ? { until: save.until } : {}),
      ...(save.fragile ? { fragile: true as const } : {}),
      ...(save.cause ? { cause: save.cause } : {}),
      ...(save.daze ? { daze: true as const } : {}),
    };
    const same = (e: CombatEffect) => e.condition === condition && e.name === effect.name;
    next = {
      ...next,
      combatants: next.combatants.map((x) =>
        x.id === c.id ? { ...x, effects: [...x.effects.filter((e) => !same(e)), effect] } : x,
      ),
    };
  }
  return next;
}

/** Figuren eines Kampfeintrags (direkt verknüpft oder über den Bogen). */
function tokensOf(ctx: ConditionCtx, c: Combatant): string[] {
  if (c.tokenId) return [c.tokenId];
  return c.characterId ? linkedTokens(ctx.db, ctx.advId, c.characterId).map((t) => t.id) : [];
}

/** Zustände beendeter Effekte entfernen, sofern kein verbliebener Effekt denselben Zustand hält. */
export function clearEffectConditions(
  ctx: ConditionCtx,
  c: Combatant,
  ended: readonly CombatEffect[],
): void {
  for (const e of ended) {
    if (!e.condition) continue;
    if (c.effects.some((x) => x.id !== e.id && x.condition === e.condition)) continue;
    for (const id of tokensOf(ctx, c)) setTokenCondition(ctx, id, e.condition, false);
  }
}

/**
 * Schaden: Effekte mit `fragile` (Lahmlegen, Feinde einschüchtern) enden, außer der Schaden gehört
 * zum selben Treffer. Liefert den Kampfstand, falls er sich ändert.
 */
export function endFragile(
  ctx: ConditionCtx,
  combat: Combat,
  /** Figur oder Bogen. */
  id: string,
  { hp, source }: { hp: number | null; source?: string | undefined },
): Combat | null {
  const c = combatantOf(ctx, combat, id) ?? combat.combatants.find((x) => x.characterId === id);
  const ended = c?.effects.filter((e) => e.fragile && (!source || e.cause !== source)) ?? [];
  if (!c || !ended.length) return null;
  const effects = c.effects.filter((e) => !ended.includes(e));
  // Auf 0 TP bleibt bewusstlos, wer fällt; alles andere endet.
  const fallen = hp !== null && hp <= 0;
  const lifted = ended.filter((e) => !fallen || e.condition !== 'unconscious');
  clearEffectConditions(ctx, { ...c, effects }, lifted);
  for (const e of ended)
    ctx.post({
      kind: 'system',
      text: `Effekt „${e.name}“ auf ${c.name} endet.`,
      i18n: { key: 'logEffectEnded', params: { effect: e.name, name: c.name } },
      roll: null,
      hidden: ctx.rooms.combatantSecret(ctx.advId, c),
      about: c.tokenId ?? c.characterId,
      who: { name: c },
      characterName: null,
      target: null,
    });
  return {
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === c.id ? { ...x, effects } : x)),
  };
}

/** Taumelhieb: Nachteil auf diesen einen Rettungswurf? Verbraucht die Marke im gespeicherten Kampf. */
export function takeStagger(ctx: ConditionCtx, id: string): boolean {
  const combat = getAdventure(ctx.db, ctx.advId)?.combat;
  if (!combat?.active) return false;
  const c = combatantOf(ctx, combat, id) ?? combat.combatants.find((x) => x.characterId === id);
  if (!c || !isStaggered(c)) return false;
  const next = consumeStagger(combat, new Set([c.id]));
  ctx.db
    .prepare('UPDATE adventures SET combat = ? WHERE id = ?')
    .run(JSON.stringify(next), ctx.advId);
  ctx.rooms.broadcastCombat(ctx.advId, next);
  return true;
}

/**
 * Ende des Zugs (Gruppe: aller Mitglieder): Effekte mit Rettungswurf würfelt der Server neu (W20 + Bonus des
 * Bogens gegen den SG). Erfolg beendet Effekt und Zustand. Gibt den neuen Kampfstand zurück.
 */
export function endTurnSaves(ctx: ConditionCtx, combat: Combat, rng: Rng): Combat {
  return turnMembers(combat).reduce((state, c) => repeatSaves(ctx, state, c, rng), combat);
}

function repeatSaves(ctx: ConditionCtx, combat: Combat, c: Combatant, rng: Rng): Combat {
  if (!c.effects.some((e) => e.save)) return combat;
  const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) : null;
  // Gefallene Mitglieder einer Gruppe hatten keinen Zug.
  if (c.id !== combat.currentId && tok?.hp === 0) return combat;
  const charId = c.characterId ?? tok?.characterId ?? null;
  const ch = charId ? getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId) : null;
  const aura = auraSaveTerm(ctx, tok?.id ?? charId);
  const ended: CombatEffect[] = [];
  let staggered = isStaggered(c);
  for (const e of c.effects) {
    if (!e.save) continue;
    const who = tok?.id ?? charId;
    const edge = traitEdge(ctx, who, { kind: 'save', ...e.save, condition: e.condition });
    const mode = staggered ? 'disadvantage' : 'normal';
    staggered = false;
    const expression = saveExpression(editionOf(ctx), ch ?? null, e.save.ability, mode) + aura;
    const roll = edge.note(
      rollDice(edge.apply(withEffects(ctx, who, 'save', expression), expression), rng),
    );
    const success = roll.total >= e.save.dc;
    if (success) ended.push(e);
    const params = { name: c.name, effect: e.name, dc: e.save.dc };
    ctx.post({
      kind: 'roll',
      text: `${c.name} wiederholt den Rettungswurf gegen „${e.name}“ (SG ${e.save.dc}).`,
      i18n: { key: success ? 'logSaveRepeatOk' : 'logSaveRepeatFail', params },
      roll,
      hidden: ctx.rooms.combatantSecret(ctx.advId, c),
      about: c.tokenId ?? c.characterId,
      characterName: c.name,
      who: { speaker: c, name: c },
      target: null,
    });
  }
  const steady = consumeStagger(combat, new Set([c.id]));
  if (ended.length === 0) return steady;
  const effects = c.effects.filter((e) => !ended.includes(e));
  clearEffectConditions(ctx, { ...c, effects }, ended);
  return {
    ...steady,
    combatants: steady.combatants.map((x) => (x.id === c.id ? { ...x, effects } : x)),
  };
}
