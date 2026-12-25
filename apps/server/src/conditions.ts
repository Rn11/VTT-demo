import { randomInt } from 'node:crypto';
import {
  type Advantage,
  consumeStagger,
  isStaggered,
  nameUnknown,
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
  type Token,
  type TokenBreak,
} from '@vtt/shared';
import { withEffects } from './effects';
import { traitEdge } from './traits';
import { newId, type Db } from './db';
import { getAdventure, getOne, toCharacter, toToken, editionOf } from './repo';
import { linkedTokens } from './hplink';
import { auraSaveTerm } from './areas';
import { addBreak, dropBreaks, figuresOf, storeBreaks } from './breaks';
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

const serverRng: Rng = (sides) => randomInt(1, sides + 1);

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
  if (!on) dropBreaks(ctx, tok.id, condition);
}

/** Zustand endet; bewusstlos bleibt, wer mit 0 TP am Boden liegt. */
export function liftCondition(ctx: ConditionCtx, tokenId: string, condition: Condition): void {
  const fallen =
    condition === 'unconscious' && getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId)?.hp === 0;
  if (fallen) dropBreaks(ctx, tokenId, condition);
  else setTokenCondition(ctx, tokenId, condition, false);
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
  if (!on) dropBreaks(ctx, ch.id, condition);
}

/** Kampfeintrag zu einer Figur (direkt oder über denselben Bogen). */
export function combatantOf(
  ctx: ConditionCtx,
  combat: Combat,
  tokenId: string,
): Combatant | undefined {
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
  save: Pick<
    SaveResult,
    'condition' | 'rounds' | 'until' | 'fragile' | 'shake' | 'deepen' | 'cause' | 'daze'
  > &
    Partial<Pick<SaveResult, 'repeat' | 'ability' | 'dc' | 'magic'>>,
  label: string,
  failedTokenIds: readonly string[],
  rng: Rng = serverRng,
): Combat {
  const condition = save.condition;
  if (!condition) return combat;
  const deepen = save.deepen && save.ability && save.dc ? condition : undefined;
  const again =
    save.ability && save.dc
      ? { ability: save.ability, dc: save.dc, ...(save.magic ? { magic: true as const } : {}) }
      : undefined;
  let next = combat;
  // Wer schon bewusstlos ist, schläft nicht noch einmal ein: Der laufende Effekt bliebe sonst ohne Ende.
  const already = (id: string) =>
    !!deepen && !!getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.conditions.includes(deepen);
  for (const tokenId of failedTokenIds.filter((id) => !already(id))) {
    const c = combat.active && save.rounds ? combatantOf(ctx, next, tokenId) : undefined;
    if (!c || !save.rounds) {
      // Ohne Züge fällt der zweite Rettungswurf sofort.
      const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
      if (!tok || (deepen && again && resists(ctx, tok, label, again, condition, rng))) continue;
      setTokenCondition(ctx, tokenId, condition, true);
      if (save.fragile || save.shake) addBreak(ctx, tokenId, breakOf(save, condition, label));
      continue;
    }
    if (!deepen) setTokenCondition(ctx, tokenId, condition, true);
    const effect: CombatEffect = {
      id: newId(),
      name: label.slice(0, 60),
      rounds: save.rounds,
      ...(deepen ? { deepen } : { condition }),
      ...((save.repeat || deepen) && again ? { save: again } : {}),
      ...(save.until ? { until: save.until } : {}),
      ...(save.fragile ? { fragile: true as const } : {}),
      ...(save.shake ? { shake: true as const } : {}),
      ...(save.cause ? { cause: save.cause } : {}),
      ...(save.daze ? { daze: true as const } : {}),
    };
    const same = (e: CombatEffect) =>
      (e.condition ?? e.deepen) === condition && e.name === effect.name;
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
    for (const id of tokensOf(ctx, c)) liftCondition(ctx, id, e.condition);
  }
}

type Ending = Pick<SaveResult, 'fragile' | 'shake' | 'cause'>;

/**
 * Schaden: Effekte mit `fragile` (Schlaf, Lahmlegen, Feinde einschüchtern) enden, außer der Schaden
 * gehört zum selben Treffer. Liefert den Kampfstand, falls er sich ändert.
 */
export const endFragile = (
  ctx: ConditionCtx,
  combat: Combat,
  id: string,
  source?: string,
): Combat | null =>
  endEarly(ctx, combat, id, (e) => !!e.fragile && (!source || e.cause !== source));

/** Beendet, was `ends` trifft: im Kampf und an der Figur; auf 0 TP bleibt bewusstlos, wer fällt. */
export function endEarly(
  ctx: ConditionCtx,
  combat: Combat,
  /** Figur oder Bogen. */
  id: string,
  ends: (e: Ending) => boolean,
): Combat | null {
  const c = combatantOf(ctx, combat, id) ?? combat.combatants.find((x) => x.characterId === id);
  const ended = c?.effects.filter(ends) ?? [];
  const effects = c?.effects.filter((e) => !ended.includes(e)) ?? [];
  endBreaks(ctx, id, ends, effects);
  if (!c || !ended.length) return null;
  clearEffectConditions(ctx, { ...c, effects }, ended);
  for (const e of ended) announceEnd(ctx, e.name, c, c.tokenId ?? c.characterId);
  return {
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === c.id ? { ...x, effects } : x)),
  };
}

function endBreaks(
  ctx: ConditionCtx,
  id: string,
  ends: (e: Ending) => boolean,
  effects: readonly CombatEffect[],
): void {
  for (const t of figuresOf(ctx, id)) {
    const ended = t.breaks?.filter(ends) ?? [];
    if (!ended.length) continue;
    const left = t.breaks!.filter((b) => !ended.includes(b));
    storeBreaks(ctx, t.id, left);
    const held = (x: Condition) => [...effects, ...left].some((e) => e.condition === x);
    for (const b of ended) {
      if (held(b.condition) || !t.conditions.includes(b.condition)) continue;
      liftCondition(ctx, t.id, b.condition);
      announceEnd(ctx, b.name, saverOf(t), t.id);
    }
  }
}

function announceEnd(ctx: ConditionCtx, effect: string, who: Saver, about: string | null): void {
  ctx.post({
    kind: 'system',
    text: `Effekt „${effect}“ auf ${who.name} endet.`,
    i18n: { key: 'logEffectEnded', params: { effect, name: who.name } },
    roll: null,
    hidden: ctx.rooms.combatantSecret(ctx.advId, who),
    about,
    who: { name: who },
    characterName: null,
    target: null,
  });
}

const breakOf = (e: Ending, condition: Condition, name: string): TokenBreak => ({
  condition,
  name: name.slice(0, 60),
  ...(e.fragile ? { fragile: true } : {}),
  ...(e.shake ? { shake: true } : {}),
  ...(e.cause ? { cause: e.cause } : {}),
});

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
  const ended: CombatEffect[] = [];
  const deepened: CombatEffect[] = [];
  let staggered = isStaggered(c);
  for (const e of c.effects) {
    if (!e.save) continue;
    const mode = staggered ? 'disadvantage' : 'normal';
    staggered = false;
    const success = saveAgain(ctx, c, e.name, e.save, e.condition ?? e.deepen, mode, rng);
    if (success) ended.push(e);
    else if (e.deepen) deepened.push(e);
  }
  const steady = consumeStagger(combat, new Set([c.id]));
  if (!ended.length && !deepened.length) return steady;
  for (const e of deepened)
    for (const id of tokensOf(ctx, c)) setTokenCondition(ctx, id, e.deepen!, true);
  const effects = c.effects.flatMap((e): CombatEffect[] => {
    if (ended.includes(e)) return [];
    if (!deepened.includes(e)) return [e];
    // Zweiter Misserfolg: Der Zustand hält, ein weiterer Wurf steht nicht zu.
    const { deepen, save: _s, ...rest } = e;
    return [{ ...rest, condition: deepen! }];
  });
  clearEffectConditions(ctx, { ...c, effects }, ended);
  return {
    ...steady,
    combatants: steady.combatants.map((x) => (x.id === c.id ? { ...x, effects } : x)),
  };
}

type Saver = Pick<Combatant, 'name' | 'hidden' | 'tokenId' | 'characterId'> & {
  unknown?: boolean | undefined;
};

const saverOf = (t: Token): Saver => ({
  name: t.name,
  hidden: false,
  tokenId: t.id,
  characterId: t.characterId,
  unknown: nameUnknown(t),
});

/** Ein weiterer Rettungswurf gegen eine laufende Wirkung, offen im Protokoll. */
function saveAgain(
  ctx: ConditionCtx,
  c: Saver,
  effect: string,
  save: NonNullable<CombatEffect['save']>,
  condition: Condition | undefined,
  mode: Advantage,
  rng: Rng,
): boolean {
  const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) : null;
  const charId = c.characterId ?? tok?.characterId ?? null;
  const ch = charId ? getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId) : null;
  const who = tok?.id ?? charId;
  const edge = traitEdge(ctx, who, { kind: 'save', ...save, condition });
  const expression =
    saveExpression(editionOf(ctx), ch ?? null, save.ability, mode) + auraSaveTerm(ctx, who);
  const roll = edge.note(
    rollDice(edge.apply(withEffects(ctx, who, 'save', expression), expression), rng),
  );
  const success = roll.total >= save.dc;
  ctx.post({
    kind: 'roll',
    text: `${c.name} wiederholt den Rettungswurf gegen „${effect}“ (SG ${save.dc}).`,
    i18n: {
      key: success ? 'logSaveRepeatOk' : 'logSaveRepeatFail',
      params: { name: c.name, effect, dc: save.dc },
    },
    roll,
    hidden: ctx.rooms.combatantSecret(ctx.advId, c),
    about: c.tokenId ?? c.characterId,
    characterName: c.name,
    who: { speaker: c, name: c },
    target: null,
  });
  return success;
}

/** Zweiter Rettungswurf ohne laufenden Kampf (Schlaf 2024). */
function resists(
  ctx: ConditionCtx,
  t: Token,
  effect: string,
  save: NonNullable<CombatEffect['save']>,
  condition: Condition,
  rng: Rng,
): boolean {
  return saveAgain(ctx, saverOf(t), effect.slice(0, 60), save, condition, 'normal', rng);
}
