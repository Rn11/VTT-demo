import { randomInt } from 'node:crypto';
import {
  exhaustedExpression,
  exhaustionLevel,
  MAX_COMBATANTS,
  MAX_EFFECTS,
  fieldRollExpression,
  endTurn,
  freshTurn,
  getTemplate,
  rollDice,
  type ClientMessage,
  type Combat,
  type CombatEffect,
  type Combatant,
  placeFollowers,
  grapplerOf,
} from '@vtt/shared';
import { clearEffectConditions, endTurnSaves, type ConditionCtx } from './conditions';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toCharacter, toToken, type AdventureRow } from './repo';
import type { Conn, Rooms } from './rooms';
import { ActionError, type NewMessage } from './actions';
import { combatantSheet, setEconomy, spendFor } from './economy';
import { standardAction } from './standard';
import { maneuver, releaseAll } from './maneuver';
import { ageAreas, endCombatAreas } from './areas';
import { endConcentration, endConcentrationFor, endReadied } from './concentration';
import { casterKeyOf, combatBuffCasters, tickBuffs } from './buffs';
import { endCombatSummons, tickSummons } from './summons';
import { monsterTurnStart, useLegendary } from './legendary';
import { advanceCombatTime } from './gametime';

export type CombatMessage = Extract<ClientMessage, { type: `combat.${string}` }>;

export interface CombatCtx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  adv: AdventureRow;
  post: (m: NewMessage, asGm?: boolean) => void;
}

const INITIATIVE_FIELD = 'init';
const DEFAULT_INITIATIVE = 'd20';

/** Absteigend nach Initiative; ohne Wert ans Ende; bei Gleichstand bleibt die Reihenfolge. */
export function sortCombatants(list: readonly Combatant[]): Combatant[] {
  const rank = (c: Combatant) => c.initiative ?? -Infinity;
  // Beschworene/Begleiter mit Initiative „wie der Wirker“ stehen direkt hinter ihm.
  return placeFollowers([...list].sort((a, b) => rank(b) - rank(a)));
}

export interface Expired {
  combatant: Combatant;
  effect: string;
  ended: CombatEffect;
}

/** Nächster Zug. Zu Beginn eines Zugs zählen dessen Effekte herunter; abgelaufene fallen weg. */
export function advance(
  combat: Combat,
  skip: (c: Combatant) => boolean = () => false,
): { combat: Combat; expired: Expired[] } {
  const list = combat.combatants;
  if (list.length === 0) return { combat, expired: [] };
  const idx = list.findIndex((c) => c.id === combat.currentId);
  // Übersprungene (z. B. gefallene NSC) überspringen; sind alle betroffen, normal weiter.
  let step = 1;
  while (step < list.length && skip(list[(Math.max(idx, -1) + step) % list.length]!)) step++;
  if (step === list.length) step = 1;
  const wraps = idx === -1 ? true : idx + step >= list.length;
  const nextIdx = idx === -1 ? (step - 1) % list.length : (idx + step) % list.length;
  const round = idx === -1 ? Math.max(combat.round, 1) : wraps ? combat.round + 1 : combat.round;
  const next = list[nextIdx]!;
  const expired: Expired[] = [];
  const effects = next.effects
    .map((e) => ({ ...e, rounds: e.rounds - 1 }))
    .filter((e) => {
      if (e.rounds > 0) return true;
      expired.push({ combatant: next, effect: e.name, ended: e });
      return false;
    });
  // Neuer Zug: Bewegung, Spurt, Aktion, Bonusaktion und Reaktion erneuern; Rückzug des Vorgängers endet.
  const combatants = list.map((c, i) =>
    i === nextIdx
      ? { ...freshTurn(c), effects, moved: 0, dash: false }
      : i === idx
        ? endTurn(c)
        : c,
  );
  return { combat: { ...combat, round, currentId: next.id, combatants }, expired };
}

/** Einen Zug zurück (ohne Effekte zurückzuzählen). */
export function retreat(combat: Combat): Combat {
  const list = combat.combatants;
  const idx = list.findIndex((c) => c.id === combat.currentId);
  if (idx === -1) return combat;
  if (idx > 0) return { ...combat, currentId: list[idx - 1]!.id };
  if (combat.round <= 1) return combat;
  return { ...combat, round: combat.round - 1, currentId: list[list.length - 1]!.id };
}

/** Bereitgehaltener Zauber verfällt: Konzentration (und Platz) sind weg. */
function lapseReadied(ctx: CombatCtx, c: Combatant): void {
  endReadied(conditionCtx(ctx), c.characterId ?? c.tokenId, 'lapsed');
}

/** NSC mit Figur auf 0 LP: im Kampf überspringen (Spielerfiguren nicht – Todesrettungswürfe). */
function fallenNpc(ctx: CombatCtx, c: Combatant): boolean {
  if (!c.tokenId) return false;
  const tok = getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id);
  return !!tok && !tok.ownerPlayerId && tok.hp === 0;
}

function initiativeExpression(ctx: CombatCtx, c: Combatant): string {
  if (!c.characterId) return DEFAULT_INITIATIVE;
  const ch = getOne(ctx.db, 'characters', toCharacter, c.characterId, ctx.adv.id);
  if (!ch) return DEFAULT_INITIATIVE;
  const field = getTemplate(ch.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === INITIATIVE_FIELD);
  const expr =
    (field && fieldRollExpression(field, ch.values[INITIATIVE_FIELD], ch.values)) ??
    DEFAULT_INITIATIVE;
  // Initiative ist ein GE-Attributswurf: Erschöpfung gibt Nachteil.
  return exhaustedExpression(expr, exhaustionLevel(ch.values), 'check');
}

/** Gehört der Eintrag (über Charakter oder Figur) dem Spieler? */
function ownedBy(ctx: CombatCtx, c: Combatant, playerId: string): boolean {
  const advId = ctx.adv.id;
  if (c.characterId) {
    const ch = getOne(ctx.db, 'characters', toCharacter, c.characterId, advId);
    if (ch?.ownerPlayerId === playerId) return true;
  }
  if (c.tokenId) {
    const t = getOne(ctx.db, 'tokens', toToken, c.tokenId, advId);
    if (t?.ownerPlayerId === playerId) return true;
  }
  return false;
}

export function saveCombat(db: Db, rooms: Rooms, advId: string, combat: Combat): void {
  db.prepare('UPDATE adventures SET combat = ? WHERE id = ?').run(JSON.stringify(combat), advId);
  rooms.broadcastCombat(advId, combat);
}

function save(ctx: CombatCtx, combat: Combat): void {
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, combat);
}

const deny = (): never => {
  throw new ActionError('forbidden');
};

function find(combat: Combat, id: string): Combatant {
  const c = combat.combatants.find((x) => x.id === id);
  if (!c) throw new ActionError('notFound', { what: 'combatant' });
  return c;
}

const patch = (combat: Combat, id: string, fn: (c: Combatant) => Combatant): Combat => ({
  ...combat,
  combatants: combat.combatants.map((c) => (c.id === id ? fn(c) : c)),
});

const rng = (sides: number) => randomInt(1, sides + 1);

function conditionCtx(ctx: CombatCtx): ConditionCtx {
  return { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, post: (m) => ctx.post(m) };
}

/** Abgelaufene Effekte melden und ihre Zustände von den Figuren nehmen. */
function announceExpired(ctx: CombatCtx, combat: Combat, expired: Expired[]): void {
  for (const e of expired) {
    const now = combat.combatants.find((c) => c.id === e.combatant.id) ?? e.combatant;
    clearEffectConditions(conditionCtx(ctx), now, [e.ended]);
    ctx.post(
      {
        kind: 'system',
        text: `Effekt „${e.effect}“ auf ${e.combatant.name} endet.`,
        i18n: { key: 'logEffectEnded', params: { effect: e.effect, name: e.combatant.name } },
        roll: null,
        hidden: ctx.rooms.combatantSecret(ctx.adv.id, e.combatant),
        about: e.combatant.tokenId ?? e.combatant.characterId,
        characterName: null,
        target: null,
      },
      true,
    );
  }
}

/** Kampfende fürs Protokoll und den Sitzungsrückblick; verdeckt, wenn Spieler niemanden sahen. */
function logCombatEnd(ctx: CombatCtx, rounds: number, hidden: boolean): void {
  ctx.post(
    {
      kind: 'system',
      text: `Kampf beendet (Runden: ${rounds}).`,
      i18n: { key: 'logCombatEnd', params: { rounds: String(rounds) } },
      roll: null,
      hidden,
      characterName: null,
      target: null,
    },
    true,
  );
}

/** Zugbeginn: Dauerwirkungen des Wirkers zählen herunter; abgelaufen = Konzentration endet. */
function tickCasterBuffs(ctx: CombatCtx, combat: Combat): void {
  const cur = combat.combatants.find((c) => c.id === combat.currentId);
  if (!cur) return;
  const tok = cur.tokenId ? getOne(ctx.db, 'tokens', toToken, cur.tokenId, ctx.adv.id) : undefined;
  const key = cur.characterId ?? tok?.characterId ?? cur.tokenId;
  if (!key) return;
  const cc = conditionCtx(ctx);
  const buffsExpired = tickBuffs(cc, key);
  const summonsExpired = tickSummons(cc, key);
  if (buffsExpired || summonsExpired) endConcentration(cc, key, 'expired', cur.tokenId ?? key);
  for (const castId of ageAreas(cc, 1, (a) => a.caster === key))
    endConcentrationFor(cc, castId, 'expired');
}

/** Neue Runde: Flächen von Wirkern, die nie am Zug sind (nicht im Kampf, gefallen), altern hier. */
function tickIdleAreas(ctx: CombatCtx, combat: Combat): void {
  const cc = conditionCtx(ctx);
  const acting = new Set(
    combat.combatants
      .filter((c) => !fallenNpc(ctx, c))
      .map((c) => c.characterId ?? (c.tokenId ? casterKeyOf(cc, c.tokenId) : null)),
  );
  for (const castId of ageAreas(cc, 1, (a) => !acting.has(a.caster)))
    endConcentrationFor(cc, castId, 'expired');
}

function rollInitiative(ctx: CombatCtx, combat: Combat, ids: string[]): Combat {
  const v = ctx.conn.viewer;
  const targets = [...new Set(ids)].map((id) => find(combat, id));
  // Erst alles prüfen, dann würfeln: kein halber Wurf bei Ablehnung.
  // Spieler würfeln nur einmal; Neuwurf bleibt der Spielleitung vorbehalten.
  if (v.role === 'player') {
    for (const c of targets)
      if (c.hidden || c.initiative !== null || !ownedBy(ctx, c, v.playerId)) deny();
  }
  let next = combat;
  for (const c of targets) {
    const id = c.id;
    const roll = rollDice(initiativeExpression(ctx, c), rng);
    next = patch(next, id, (x) => ({ ...x, initiative: roll.total }));
    ctx.post({
      kind: 'roll',
      text: 'Initiative',
      roll,
      hidden: ctx.rooms.combatantSecret(ctx.adv.id, c),
      about: c.tokenId ?? c.characterId,
      characterName: c.name,
      target: null,
    });
  }
  return { ...next, combatants: sortCombatants(next.combatants) };
}

function requireRef(ctx: CombatCtx, table: 'tokens' | 'characters', id: string | null): void {
  if (!id) return;
  const row = ctx.db
    .prepare(`SELECT 1 FROM ${table} WHERE id = ? AND adventure_id = ?`)
    .get(id, ctx.adv.id);
  if (!row) throw new ActionError('notFound', { what: table === 'tokens' ? 'token' : 'character' });
}

/** Begleiter (Tiergefährte) handeln mit der Initiative ihres Charakters; sonst null. */
function companionLeader(ctx: CombatCtx, characterId: string | null): string | null {
  if (!characterId) return null;
  return getOne(ctx.db, 'characters', toCharacter, characterId, ctx.adv.id)?.companionOf ?? null;
}

/** Spurt an/aus: verbraucht die Aktion (D&D 5e) bzw. gibt sie zurück, wenn sie dafür verbraucht war. */
function dashed(ctx: CombatCtx, combat: Combat, cur: Combatant, on: boolean): Combat {
  const ectx = { db: ctx.db, advId: ctx.adv.id, combat, isGm: ctx.conn.viewer.role === 'gm' };
  if (!on) {
    const back = cur.action === 'dash' ? setEconomy(combat, cur, 'action', false) : combat;
    return patch(back, cur.id, (c) => ({ ...c, dash: false }));
  }
  const spent = spendFor(ectx, cur, 'action', combatantSheet(ectx, cur)) ?? combat;
  return patch(spent, cur.id, (c) => ({
    ...c,
    dash: true,
    ...(spent !== combat && !cur.action ? { action: 'dash' as const } : {}),
  }));
}

export function handleCombat(ctx: CombatCtx, msg: CombatMessage): void {
  const v = ctx.conn.viewer;
  const combat = ctx.adv.combat;

  switch (msg.type) {
    case 'combat.start': {
      const started: Combat = { ...combat, active: true, round: 0, currentId: null };
      const { combat: next, expired } = advance(started);
      save(ctx, { ...next, round: 1 });
      announceExpired(ctx, next, expired);
      tickCasterBuffs(ctx, next);
      return;
    }
    case 'combat.end': {
      // Vor dem Aufräumen prüfen: danach fehlen beschworene Figuren.
      const secret = combat.combatants.every((c) => ctx.rooms.combatantSecret(ctx.adv.id, c));
      save(ctx, { active: false, round: 0, currentId: null, combatants: [] });
      // Griffe enden mit dem Kampf.
      releaseAll(ctx, combat);
      for (const c of combat.combatants) if (c.readied?.spell) lapseReadied(ctx, c);
      // Effekte enden mit dem Kampf, ihre Zustände ebenso.
      for (const c of combat.combatants)
        clearEffectConditions(conditionCtx(ctx), { ...c, effects: [] }, c.effects);
      // 1-Minuten-Zauber (Segnen, Hast …) enden mit dem Kampf.
      for (const key of combatBuffCasters({ db: ctx.db, advId: ctx.adv.id }))
        endConcentration(conditionCtx(ctx), key, 'expired');
      // Beschwörungen von höchstens 1 Minute (Spirituelle Waffe) ebenso.
      endCombatSummons(conditionCtx(ctx));
      for (const castId of endCombatAreas(conditionCtx(ctx)))
        endConcentrationFor(conditionCtx(ctx), castId, 'expired');
      // Abgelaufene Runden zählen als Spielzeit (6 s je Runde).
      advanceCombatTime(conditionCtx(ctx), combat.round);
      if (combat.active) logCombatEnd(ctx, combat.round, secret);
      return;
    }
    case 'combat.add': {
      if (combat.combatants.length + msg.entries.length > MAX_COMBATANTS)
        throw new ActionError('tooManyCombatants');
      const added: Combatant[] = msg.entries.map((e) => {
        requireRef(ctx, 'tokens', e.tokenId);
        requireRef(ctx, 'characters', e.characterId);
        const follows = companionLeader(ctx, e.characterId);
        return {
          id: newId(),
          name: e.name,
          tokenId: e.tokenId,
          characterId: e.characterId,
          hidden: e.hidden,
          initiative: e.initiative ?? null,
          effects: [],
          ...(follows ? { follows } : {}),
        };
      });
      save(ctx, { ...combat, combatants: sortCombatants([...combat.combatants, ...added]) });
      return;
    }
    case 'combat.update': {
      find(combat, msg.id);
      const next = patch(combat, msg.id, (c) => ({
        ...c,
        name: msg.name ?? c.name,
        initiative: msg.initiative === undefined ? c.initiative : msg.initiative,
        hidden: msg.hidden ?? c.hidden,
      }));
      save(ctx, { ...next, combatants: sortCombatants(next.combatants) });
      return;
    }
    case 'combat.remove': {
      find(combat, msg.id);
      const list = combat.combatants;
      const idx = list.findIndex((c) => c.id === msg.id);
      const rest = list.filter((c) => c.id !== msg.id);
      const currentId =
        combat.currentId === msg.id
          ? ((rest[idx] ?? rest[0] ?? null)?.id ?? null)
          : combat.currentId;
      save(ctx, { ...combat, currentId, combatants: rest });
      const gone = list[idx]!;
      clearEffectConditions(conditionCtx(ctx), { ...gone, effects: [] }, gone.effects);
      if (gone.readied?.spell) lapseReadied(ctx, gone);
      return;
    }
    case 'combat.roll':
      save(ctx, rollInitiative(ctx, combat, msg.ids));
      return;
    case 'combat.next': {
      if (!combat.active) throw new ActionError('noCombat');
      if (v.role === 'player') {
        const cur = combat.combatants.find((c) => c.id === combat.currentId);
        if (!cur || cur.hidden || !ownedBy(ctx, cur, v.playerId)) deny();
      }
      // Zugende: Rettungswürfe gegen Zustände wiederholen, dann weiter.
      const afterSaves = endTurnSaves(conditionCtx(ctx), combat, rng);
      const advanced = advance(afterSaves, (c) => fallenNpc(ctx, c));
      const { expired } = advanced;
      // Monster: legendäre Aktionen frisch, Aufladung würfeln.
      const next = monsterTurnStart(ctx, advanced.combat, rng);
      save(ctx, next);
      announceExpired(ctx, next, expired);
      tickCasterBuffs(ctx, next);
      if (next.round > combat.round) tickIdleAreas(ctx, next);
      // Eigener Zug beginnt: nicht ausgelöster, bereitgehaltener Zauber verfällt.
      const lapsed = afterSaves.combatants.find((c) => c.id === next.currentId);
      if (lapsed?.readied?.spell) lapseReadied(ctx, lapsed);
      return;
    }
    case 'combat.dash': {
      if (!combat.active) throw new ActionError('noCombat');
      const cur = combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur) throw new ActionError('notFound', { what: 'combatant' });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v.playerId))) deny();
      if (msg.on === !!cur.dash) return;
      save(ctx, dashed(ctx, combat, cur, msg.on));
      return;
    }
    case 'combat.standard': {
      if (!combat.active) throw new ActionError('noCombat');
      const cur = combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur) throw new ActionError('notFound', { what: 'combatant' });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v.playerId))) deny();
      save(ctx, standardAction(ctx, combat, cur, msg));
      return;
    }
    case 'combat.maneuver': {
      if (!combat.active) throw new ActionError('noCombat');
      // Loslassen: wer die Figur hält, jederzeit; sonst die Figur am Zug.
      const cur =
        msg.maneuver === 'release' && msg.targetId
          ? grapplerOf(combat, msg.targetId)
          : combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur)
        throw new ActionError(msg.maneuver === 'release' ? 'notGrappling' : 'notFound', {
          what: 'combatant',
        });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v.playerId))) deny();
      save(ctx, maneuver(ctx, combat, cur, msg));
      return;
    }
    case 'combat.economy': {
      if (!combat.active) throw new ActionError('noCombat');
      const c = find(combat, msg.id);
      // Spieler: nur eigene Einträge und nur verbrauchen (nicht zurückholen).
      if (v.role === 'player' && (c.hidden || !msg.used || !ownedBy(ctx, c, v.playerId))) deny();
      save(ctx, setEconomy(combat, c, msg.slot, msg.used));
      return;
    }
    case 'combat.prev':
      if (!combat.active) throw new ActionError('noCombat');
      save(ctx, retreat(combat));
      return;
    case 'combat.effect.add': {
      const c = find(combat, msg.id);
      if (c.effects.length >= MAX_EFFECTS) throw new ActionError('tooManyEffects');
      save(
        ctx,
        patch(combat, msg.id, (x) => ({
          ...x,
          effects: [...x.effects, { id: newId(), name: msg.name, rounds: msg.rounds }],
        })),
      );
      return;
    }
    case 'combat.legendary':
      save(ctx, useLegendary(ctx, combat, msg.id, msg.option));
      return;
    case 'combat.effect.remove': {
      const c = find(combat, msg.id);
      const ended = c.effects.filter((e) => e.id === msg.effectId);
      const after = { ...c, effects: c.effects.filter((e) => e.id !== msg.effectId) };
      save(
        ctx,
        patch(combat, msg.id, () => after),
      );
      clearEffectConditions(conditionCtx(ctx), after, ended);
      return;
    }
  }
}
