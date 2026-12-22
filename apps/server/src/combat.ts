import { randomInt } from 'node:crypto';
import {
  exhaustedExpression,
  exhaustionLevel,
  EMPTY_COMBAT,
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
  baseName,
  isOnTurn,
  turnMembers,
  turnUnits,
  withoutCombatant,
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
import { ageAreas, driftAreas, endCombatAreas } from './areas';
import { endConcentration, endConcentrationFor, endReadied } from './concentration';
import { casterKeyOf, combatBuffCasters, tickBuffs } from './buffs';
import { endCombatSummons, tickSummons } from './summons';
import { monsterTurnStart, useLegendary } from './legendary';
import { advanceCombatTime } from './gametime';
import { groupAlike, keptSettings, stampTurn, ungroupAll, ungroupOne } from './combatGroups';

export type CombatMessage = Extract<ClientMessage, { type: `combat.${string}` }>;

export interface CombatCtx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  adv: AdventureRow;
  post: (m: NewMessage, asGm?: boolean) => void;
  /** Zugende: Zauberflächen auslösen; liefert den Kampfstand danach. */
  endTurnAreas: (combat: Combat) => Combat;
}

const INITIATIVE_FIELD = 'init';
const DEFAULT_INITIATIVE = 'd20';

/** Absteigend nach Initiative; ohne Wert ans Ende; bei Gleichstand bleibt die Reihenfolge. */
export function sortCombatants(list: readonly Combatant[]): Combatant[] {
  const rank = (c: Combatant) => c.initiative ?? -Infinity;
  // Beschworene/Begleiter mit Initiative „wie der Wirker“ stehen direkt hinter ihm.
  // Gruppen stehen auch bei Gleichstand mit anderen beisammen.
  return placeFollowers(turnUnits([...list].sort((a, b) => rank(b) - rank(a))).flat());
}

export interface Expired {
  combatant: Combatant;
  effect: string;
  ended: CombatEffect;
}

/** Zugbeginn eines Teilnehmers: Effekte zählen herunter, Bewegung und Aktionen erneuern sich. */
function startTurn(c: Combatant): { combatant: Combatant; expired: Expired[] } {
  const aged = c.effects.map((e) => ({ ...e, rounds: e.rounds - 1 }));
  const expired = aged
    .filter((e) => e.rounds <= 0)
    .map((e) => ({ combatant: c, effect: e.name, ended: e }));
  const effects = aged.filter((e) => e.rounds > 0);
  return { combatant: { ...freshTurn(c), effects, moved: 0, dash: false }, expired };
}

/**
 * Nächster Zug (Gruppe: gemeinsam). Zu Beginn zählen die Effekte der Handelnden herunter;
 * abgelaufene fallen weg. Am Ende des Vorgängers enden Rückzug und Überraschung.
 */
export function advance(
  combat: Combat,
  skip: (c: Combatant) => boolean = () => false,
): { combat: Combat; expired: Expired[]; acting: Combatant[] } {
  const units = turnUnits(combat.combatants);
  if (units.length === 0) return { combat, expired: [], acting: [] };
  const idx = units.findIndex((u) => u.some((c) => c.id === combat.currentId));
  const down = (u: readonly Combatant[]) => u.every(skip);
  // Übersprungene (z. B. gefallene NSC) überspringen; sind alle betroffen, normal weiter.
  const at = (step: number) => units[(idx + step) % units.length]!;
  let step = 1;
  while (step < units.length && down(at(step))) step++;
  if (down(at(step))) step = 1;
  const nextIdx = (idx + step) % units.length;
  const wraps = idx + step >= units.length;
  const round = idx === -1 ? Math.max(combat.round, 1) : wraps ? combat.round + 1 : combat.round;
  const unit = units[nextIdx]!;
  const leaving = new Set((units[idx] ?? []).map((c) => c.id));
  // Gefallene Mitglieder einer Gruppe haben keinen Zug.
  const starting = new Set((down(unit) ? unit : unit.filter((c) => !skip(c))).map((c) => c.id));
  const expired: Expired[] = [];
  const combatants = combat.combatants.map((c) => {
    const left = leaving.has(c.id) ? endTurn(c) : c;
    if (!starting.has(c.id)) return left;
    const started = startTurn(left);
    expired.push(...started.expired);
    return started.combatant;
  });
  const acting = combatants.filter((c) => starting.has(c.id));
  return { combat: { ...combat, round, currentId: acting[0]!.id, combatants }, expired, acting };
}

/**
 * Wie `advance`, wenn die Figur am Zug durch die Wirkung am Zugende verschwunden sein kann (Beschworene
 * mit 0 TP): Sie hält ihren Platz bis zum Wechsel, sonst würde der Nächste übersprungen.
 */
export function advanceFrom(
  before: Combat,
  after: Combat,
  skip: (c: Combatant) => boolean,
): ReturnType<typeof advance> {
  const alive = new Set(after.combatants.map((c) => c.id));
  const gone = before.combatants.find((c) => c.id === before.currentId);
  if (!gone || turnMembers(before).some((c) => alive.has(c.id))) return advance(after, skip);
  const at = before.combatants.slice(0, before.combatants.indexOf(gone));
  const place = at.filter((c) => alive.has(c.id)).length;
  const combatants = after.combatants.toSpliced(place, 0, gone);
  const res = advance({ ...after, combatants, currentId: gone.id }, skip);
  return {
    ...res,
    combat: withoutCombatant(res.combat, gone.id),
    acting: res.acting.filter((c) => c.id !== gone.id),
  };
}

/** Einen Zug zurück (ohne Effekte zurückzuzählen). */
export function retreat(combat: Combat): Combat {
  const units = turnUnits(combat.combatants);
  const idx = units.findIndex((u) => u.some((c) => c.id === combat.currentId));
  if (idx === -1) return combat;
  if (idx > 0) return { ...combat, currentId: units[idx - 1]![0]!.id };
  if (combat.round <= 1) return combat;
  return { ...combat, round: combat.round - 1, currentId: units.at(-1)![0]!.id };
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
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, stampTurn(ctx.adv.combat, combat));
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
function tickCasterBuffs(ctx: CombatCtx, cur: Combatant): void {
  const tok = cur.tokenId ? getOne(ctx.db, 'tokens', toToken, cur.tokenId, ctx.adv.id) : undefined;
  const key = cur.characterId ?? tok?.characterId ?? cur.tokenId;
  if (!key) return;
  const cc = conditionCtx(ctx);
  const buffsExpired = tickBuffs(cc, key);
  const summonsExpired = tickSummons(cc, key);
  if (buffsExpired || summonsExpired) endConcentration(cc, key, 'expired', cur.tokenId ?? key);
  for (const castId of ageAreas(cc, 1, (a) => a.caster === key))
    endConcentrationFor(cc, castId, 'expired');
  driftAreas(cc, key, cur.tokenId, ctx.adv.combat);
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
  const secret = (c: Combatant) => ctx.rooms.combatantSecret(ctx.adv.id, c);
  // Gruppen würfeln einmal für alle Mitglieder.
  for (const [first] of turnUnits(targets)) {
    const unit = first!.group
      ? combat.combatants.filter((c) => c.group === first!.group)
      : [first!];
    // Protokoll nennt ein sichtbares Mitglied, nie die Anzahl (verriete verdeckte).
    const shown = unit.find((c) => !secret(c)) ?? first!;
    const roll = rollDice(initiativeExpression(ctx, first!), rng);
    for (const c of unit) next = patch(next, c.id, (x) => ({ ...x, initiative: roll.total }));
    ctx.post({
      kind: 'roll',
      text: 'Initiative',
      roll,
      hidden: secret(shown),
      about: shown.tokenId ?? shown.characterId,
      characterName: unit.length > 1 ? baseName(shown.name) : shown.name,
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

/** Mitten im gemeinsamen Zug nicht auflösen: Mitglieder zögen doppelt oder beendeten ihn nie. */
function requireGroupIdle(combat: Combat): void {
  if (combat.active && turnMembers(combat).length > 1) throw new ActionError('groupOnTurn');
}

export function handleCombat(ctx: CombatCtx, msg: CombatMessage): void {
  const v = ctx.conn.viewer;
  const combat = ctx.adv.combat;

  switch (msg.type) {
    case 'combat.start': {
      const started: Combat = { ...combat, active: true, round: 0, currentId: null };
      const { combat: next, expired, acting } = advance(started);
      save(ctx, { ...next, round: 1 });
      announceExpired(ctx, next, expired);
      for (const c of acting) tickCasterBuffs(ctx, c);
      return;
    }
    case 'combat.end': {
      // Vor dem Aufräumen prüfen: danach fehlen beschworene Figuren.
      const secret = combat.combatants.every((c) => ctx.rooms.combatantSecret(ctx.adv.id, c));
      save(ctx, { ...EMPTY_COMBAT, ...keptSettings(combat) });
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
      const all = [...combat.combatants, ...added];
      const list = combat.groupNpcs ? groupAlike(ctx, all, new Set(added.map((c) => c.id))) : all;
      save(ctx, { ...combat, combatants: sortCombatants(list) });
      return;
    }
    case 'combat.update': {
      const { group } = find(combat, msg.id);
      const next = patch(combat, msg.id, (c) => ({
        ...c,
        name: msg.name ?? c.name,
        hidden: msg.hidden ?? c.hidden,
      }));
      const { initiative } = msg;
      // Initiative gilt für die ganze Gruppe.
      const list = next.combatants.map((c) =>
        initiative !== undefined && (c.id === msg.id || (group && c.group === group))
          ? { ...c, initiative }
          : c,
      );
      save(ctx, { ...next, combatants: sortCombatants(list) });
      return;
    }
    case 'combat.remove': {
      const gone = find(combat, msg.id);
      save(ctx, withoutCombatant(combat, msg.id));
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
      // Zugende: Rettungswürfe gegen Zustände wiederholen, dann Zauberflächen (neue Zustände
      // würfeln erst am nächsten Zugende erneut), dann weiter.
      const afterSaves = ctx.endTurnAreas(endTurnSaves(conditionCtx(ctx), combat, rng));
      const advanced = advanceFrom(combat, afterSaves, (c) => fallenNpc(ctx, c));
      const { expired } = advanced;
      // Monster: legendäre Aktionen frisch, Aufladung würfeln.
      const next = monsterTurnStart(ctx, advanced.combat, advanced.acting, rng);
      save(ctx, next);
      announceExpired(ctx, next, expired);
      for (const c of advanced.acting) tickCasterBuffs(ctx, c);
      if (next.round > combat.round) tickIdleAreas(ctx, next);
      // Eigener Zug beginnt: nicht ausgelöster, bereitgehaltener Zauber verfällt.
      const started = new Set(advanced.acting.map((c) => c.id));
      for (const c of afterSaves.combatants)
        if (started.has(c.id) && c.readied?.spell) lapseReadied(ctx, c);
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
    case 'combat.settings': {
      const groupNpcs = msg.groupNpcs ?? !!combat.groupNpcs;
      const turnSeconds = msg.turnSeconds ?? combat.turnSeconds;
      const list = combat.combatants;
      if (!groupNpcs && combat.groupNpcs) requireGroupIdle(combat);
      const regrouped =
        groupNpcs === !!combat.groupNpcs
          ? list
          : groupNpcs
            ? groupAlike(ctx, list, new Set(list.map((c) => c.id)))
            : ungroupAll(list);
      const { groupNpcs: _g, turnSeconds: _s, ...rest } = combat;
      save(ctx, {
        ...rest,
        ...keptSettings({ ...rest, groupNpcs, turnSeconds }),
        combatants: sortCombatants(regrouped),
      });
      return;
    }
    case 'combat.ungroup':
      if (isOnTurn(combat, find(combat, msg.id))) requireGroupIdle(combat);
      save(ctx, {
        ...combat,
        combatants: sortCombatants(ungroupOne(combat.combatants, msg.id)),
      });
      return;
    case 'combat.focus':
      if (!combat.active) throw new ActionError('noCombat');
      // Nur innerhalb der Gruppe am Zug: kein Zugwechsel an den Regeln vorbei.
      if (!isOnTurn(combat, find(combat, msg.id))) deny();
      save(ctx, { ...combat, currentId: msg.id });
      return;
    case 'combat.surprise': {
      const ids = new Set(msg.ids);
      const combatants = combat.combatants.map((c) => {
        if (!ids.has(c.id)) return c;
        const { surprised: _s, ...rest } = c;
        return msg.on ? { ...rest, surprised: true } : rest;
      });
      save(ctx, { ...combat, combatants });
      return;
    }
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
