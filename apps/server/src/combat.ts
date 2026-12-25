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
  isMb,
  mbTest,
  percentInitiative,
  type ClientMessage,
  type Combat,
  type CombatEffect,
  type Combatant,
  type Message,
  LAIR_INITIATIVE,
  leaderIn,
  placeFollowers,
  turnBegun,
  ageMarks,
  combatantOfToken,
  consumeStagger,
  grapplerOf,
  baseName,
  isOnTurn,
  turnMembers,
  turnUnits,
  withoutCombatant,
  sdDying,
  INITIATIVE_LABEL,
  rulesOf,
  expressionAdvantage,
  withAdvantage,
  type Condition,
} from '@vtt/shared';
import { throwDice, type Hand } from './handDice';
import { mayRiseAgain } from './regeneration';
import { traitEdge } from './traits';
import { clearEffectConditions, endTurnSaves, type ConditionCtx } from './conditions';
import type { Db } from './db';
import { newId } from './db';
import { rollDying, settleOpenWounds } from './wounds';
import { tickDying } from './sdDying';
import { mbFightStart } from './mbGifts';
import { mbTurnEnd } from './mbBroken';
import { endBouts, tickBouts } from './madness';
import { elapseRage, rageTurnEnd, rageTurnStart } from './classFeatures';
import { elapseSacred, sacredTurnStart } from './sacredWeapon';
import { getOne, toCharacter, toToken, type AdventureRow, editionOf } from './repo';
import type { Conn, Rooms } from './rooms';
import { ActionError, type NewMessage } from './actions';
import { expireInitiative, lapseOffers, offerReroll } from './reroll';
import { combatantSheet, setEconomy, spendFor, newTurn } from './economy';
import { standardAction } from './standard';
import { standUp } from './standUp';
import { swapInitiative } from './swapInitiative';
import { maneuver, releaseAll, type Push } from './maneuver';
import { sweepClouds } from './wind';
import { ageAreas, driftAreas, endCombatAreas } from './areas';
import { endConcentration, endConcentrationFor, endReadied, focusTurn } from './concentration';
import { casterKeyOf, combatBuffCasters, endFreeBuffs, tickBuffs } from './buffs';
import { endCombatSummons, tickSummons } from './summons';
import { monsterTurnStart, useLair, useLegendary } from './legendary';
import { advanceCombatTime } from './gametime';
import { groupAlike, keptSettings, stampTurn, ungroupAll, ungroupOne } from './combatGroups';
import { owns } from './standIn';
import type { Viewer } from './visibility';

export type CombatMessage = Extract<ClientMessage, { type: `combat.${string}` }>;

export interface CombatCtx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  adv: AdventureRow;
  /** Augen vom Tisch für die Initiative. */
  hand?: Hand | undefined;
  post: (m: NewMessage, asGm?: boolean) => Message | undefined;
  /** Zugende: Zauberflächen auslösen; liefert den Kampfstand danach. */
  endTurnAreas: (combat: Combat) => Combat;
  /** Figur weggestoßen: Fallen, Gruben und Kanten am neuen Platz (liest den gespeicherten Kampf). */
  pushed: (push: Push) => void;
  /** Fällige Verstärkung setzen; liefert den Kampfstand danach. */
  reinforce: (combat: Combat, round: number) => Combat;
}

/** Gewürfelte Initiative am Protokolleintrag (für den Wiederwurf). */
export interface InitiativeNote {
  ids: string[];
  total: number;
}

const INITIATIVE_FIELD = 'init';
const DEFAULT_INITIATIVE = 'd20';

/** Absteigend nach Initiative; ohne Wert ans Ende; bei Gleichstand bleibt die Reihenfolge. */
export function sortCombatants(list: readonly Combatant[]): Combatant[] {
  const rank = (c: Combatant) => c.initiative ?? -Infinity;
  // Beschworene/Begleiter mit Initiative „wie der Wirker“ stehen direkt hinter ihm.
  // Gruppen stehen auch bei Gleichstand mit anderen beisammen.
  // Der Hort handelt bei Gleichstand zuletzt.
  const byRank = (a: Combatant, b: Combatant) =>
    rank(b) - rank(a) || Number(!!a.lair) - Number(!!b.lair);
  return placeFollowers(turnUnits([...list].sort(byRank)).flat());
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
  return { combatant: { ...freshTurn(c), effects, moved: 0, rode: 0, dash: false }, expired };
}

/** Effekte, die mit dem Zugbeginn eines anderen enden (Betäubender Schlag 2024), melden und entfernen. */
function endWith(combat: Combat, begun: ReadonlySet<string>, expired: Expired[]): Combat {
  const due = (e: CombatEffect) => !!e.until && begun.has(e.until);
  if (!combat.combatants.some((c) => c.effects.some(due))) return combat;
  return {
    ...combat,
    combatants: combat.combatants.map((c) => {
      const ended = c.effects.filter(due);
      if (!ended.length) return c;
      expired.push(...ended.map((e) => ({ combatant: c, effect: e.name, ended: e })));
      return { ...c, effects: c.effects.filter((e) => !due(e)) };
    }),
  };
}

/** Wer keinen Zug bekommt; `wraps`: Der Zug läge schon in der nächsten Runde. */
export type SkipTurn = (c: Combatant, wraps: boolean) => boolean;

export interface Advanced {
  combat: Combat;
  expired: Expired[];
  /** Wessen Zug gerade beginnt (ohne verschobene Züge, die nur weiterlaufen). */
  acting: Combatant[];
}

const undelayed = ({ delayed: _d, ...c }: Combatant): Combatant => c;

/** Zug an die nächste Einheit nach Platz `idx` (−1 = vor der ersten) geben. */
function passTurn(
  combat: Combat,
  idx: number,
  leaving: ReadonlySet<string>,
  skip: SkipTurn,
): Advanced {
  const units = turnUnits(combat.combatants);
  if (units.length === 0) return { combat, expired: [], acting: [] };
  // Übersprungene (z. B. gefallene NSC) überspringen; sind alle betroffen, normal weiter.
  const at = (step: number) => units[(idx + step) % units.length]!;
  const wrapsAt = (step: number) => idx + step >= units.length;
  const down = (step: number) => at(step).every((c) => skip(c, wrapsAt(step)));
  let step = 1;
  while (step < units.length && down(step)) step++;
  if (down(step)) step = 1;
  const wraps = wrapsAt(step);
  const round = idx === -1 ? Math.max(combat.round, 1) : wraps ? combat.round + 1 : combat.round;
  const unit = at(step);
  // Gefallene Mitglieder einer Gruppe haben keinen Zug.
  const starting = new Set(
    (down(step) ? unit : unit.filter((c) => !skip(c, wraps))).map((c) => c.id),
  );
  const expired: Expired[] = [];
  const acting: Combatant[] = [];
  const combatants = combat.combatants.map(newTurn).map((c) => {
    const ended = leaving.has(c.id) ? endTurn(c) : c;
    // Verschobene Züge gelten nur in ihrer Runde.
    const left = c.delayed && (wraps || leaving.has(c.id)) ? undelayed(ended) : ended;
    if (!starting.has(c.id) || left.delayed) return left;
    const started = startTurn(left);
    expired.push(...started.expired);
    acting.push(started.combatant);
    return started.combatant;
  });
  const currentId = combatants.find((c) => starting.has(c.id))!.id;
  const begun = new Set(acting.map((c) => c.id));
  const next = ageMarks({ ...combat, round, currentId, combatants }, leaving, begun);
  return { combat: endWith(next, begun, expired), expired, acting };
}

/**
 * Nächster Zug (Gruppe: gemeinsam). Zu Beginn zählen die Effekte der Handelnden herunter;
 * abgelaufene fallen weg. Am Ende des Vorgängers enden Rückzug und Überraschung.
 */
export function advance(combat: Combat, skip: SkipTurn = () => false): Advanced {
  const units = turnUnits(combat.combatants);
  const idx = units.findIndex((u) => u.some((c) => c.id === combat.currentId));
  return passTurn(combat, idx, new Set((units[idx] ?? []).map((c) => c.id)), skip);
}

/**
 * Hausregel „Zug verzögern“: Die Handelnden rücken hinter die nächste Einheit, die diese Runde noch
 * dran ist, und übernehmen deren Initiative. Ihr Zug endet nicht, sondern läuft dort weiter.
 * null, wenn danach niemand mehr kommt. `secret`: Hinter wen es nicht geht, weil die neue
 * Initiative einen verdeckten Teilnehmer verriete.
 */
export function delayTurn(
  combat: Combat,
  skip: SkipTurn,
  secret: (c: Combatant) => boolean = () => false,
): Advanced | null {
  const units = turnUnits(combat.combatants);
  const idx = units.findIndex((u) => u.some((c) => c.id === combat.currentId));
  const unit = units[idx];
  if (!unit || unit.some((c) => c.lair)) return null;
  const movers = new Set(unit.map((c) => c.id));
  // Begleiter stehen immer hinter ihrem Charakter: weder an ihnen vorbei noch sie von ihm weg.
  const leaderOf = leaderIn(combat.combatants);
  if (unit.some((c) => leaderOf(c))) return null;
  const behind = units.slice(idx + 1).find((u) => {
    const leader = leaderOf(u[0]!);
    if (leader && movers.has(leader.id)) return false;
    return u[0]!.initiative !== null && !u.every((c) => skip(c, false) || secret(c));
  });
  if (!behind) return null;
  const { initiative, lair } = behind[0]!;
  // Der Hort verliert Gleichstände: hinter ihm steht man erst eine Stufe tiefer.
  const moved = unit.map((c) => ({
    ...c,
    initiative: lair ? initiative! - 1 : initiative,
    delayed: true,
  }));
  const rest = combat.combatants.filter((c) => !movers.has(c.id));
  const place = rest.indexOf(behind.at(-1)!) + 1;
  const combatants = sortCombatants(rest.toSpliced(place, 0, ...moved));
  return passTurn({ ...combat, combatants }, idx - 1, new Set(), skip);
}

/**
 * Wie `advance`, wenn die Figur am Zug durch die Wirkung am Zugende verschwunden sein kann (Beschworene
 * mit 0 TP): Sie hält ihren Platz bis zum Wechsel, sonst würde der Nächste übersprungen.
 */
export function advanceFrom(before: Combat, after: Combat, skip: SkipTurn): Advanced {
  const alive = new Set(after.combatants.map((c) => c.id));
  const gone = before.combatants.find((c) => c.id === before.currentId);
  if (!gone || turnMembers(before).some((c) => alive.has(c.id))) return advance(after, skip);
  const at = before.combatants.slice(0, before.combatants.indexOf(gone));
  // Hinter den letzten Verbliebenen davor (Verstärkung kann dazwischen stehen).
  const pred = at.findLast((c) => alive.has(c.id));
  const place = after.combatants.findIndex((c) => c.id === pred?.id) + 1;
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

/** NSC mit Figur auf 0 LP: im Kampf überspringen (nicht: Spielerfiguren, laufende Sterbeuhr, Trolle). */
function fallenNpc(ctx: TurnCtx, c: Combatant): boolean {
  if (!c.tokenId) return false;
  const tok = getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id);
  if (!tok || tok.ownerPlayerId || tok.hp !== 0) return false;
  const sheet = tok.characterId
    ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.adv.id)
    : null;
  if (mayRiseAgain({ db: ctx.db, advId: ctx.adv.id }, tok)) return false;
  return !sheet || !sdDying(sheet);
}

export function initiativeExpression(
  ctx: { db: Db; advId: string },
  c: Pick<Combatant, 'characterId'>,
): string {
  if (!c.characterId) return DEFAULT_INITIATIVE;
  const ch = getOne(ctx.db, 'characters', toCharacter, c.characterId, ctx.advId);
  if (!ch) return DEFAULT_INITIATIVE;
  // Call of Cthulhu, Delta Green: Zugfolge nach Geschicklichkeit, ohne Wurf.
  const fixed = percentInitiative(ch);
  if (fixed !== null) return String(Math.max(0, fixed));
  if (isMb(ch)) return mbTest(ch, 'agility').replace('d20', 'd6');
  const field = getTemplate(ch.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === INITIATIVE_FIELD);
  const expr =
    (field && fieldRollExpression(field, ch.values[INITIATIVE_FIELD], ch.values)) ??
    DEFAULT_INITIATIVE;
  // Initiative ist ein GE-Attributswurf: Erschöpfung zählt mit.
  return exhaustedExpression(editionOf(ctx), expr, exhaustionLevel(ch.values), 'check');
}

/**
 * Regelstand 2024: Überraschte und Kampfunfähige würfeln die Initiative mit Nachteil, Unsichtbare
 * mit Vorteil. In einer Gruppe muss es auf alle zutreffen, sie würfelt nur einmal.
 */
function withInitiativeEdge(
  ctx: CombatCtx,
  unit: readonly Combatant[],
  expression: string,
): string {
  const { initiativeAdvantage, initiativeDisadvantage } = rulesOf(ctx.adv.edition);
  const all = (list: readonly Condition[], also: (c: Combatant) => boolean) =>
    unit.every((c) => also(c) || conditionsOf(ctx, c).some((x) => list.includes(x)));
  const disadvantage = all(initiativeDisadvantage, (c) => !!c.ambushed);
  if (all(initiativeAdvantage, () => false) === disadvantage) return expression;
  const edge = disadvantage ? 'disadvantage' : 'advantage';
  const own = expressionAdvantage(expression);
  if (own === 'normal') return withAdvantage(expression, edge);
  return own === edge ? expression : withAdvantage(expression, 'normal');
}

/** Zustände des Teilnehmers an Figur oder Bogen. */
function conditionsOf(ctx: CombatCtx, c: Combatant): readonly Condition[] {
  const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id) : null;
  const sheet = c.characterId
    ? getOne(ctx.db, 'characters', toCharacter, c.characterId, ctx.adv.id)
    : null;
  return tok?.conditions ?? sheet?.conditions ?? [];
}

/** Gehört der Eintrag (über Charakter oder Figur) dem Spieler? */
type TurnCtx = Pick<CombatCtx, 'db' | 'adv' | 'rooms'>;

function ownedBy(ctx: TurnCtx, c: Combatant, viewer: Viewer): boolean {
  const advId = ctx.adv.id;
  if (c.characterId) {
    const ch = getOne(ctx.db, 'characters', toCharacter, c.characterId, advId);
    if (owns(viewer, ch?.ownerPlayerId)) return true;
  }
  if (c.tokenId) {
    const t = getOne(ctx.db, 'tokens', toToken, c.tokenId, advId);
    if (owns(viewer, t?.ownerPlayerId)) return true;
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
  // Verdecktes meldet die SL: Wer den Zug beendet, läse eigene verdeckte Einträge mit.
  const post = (m: NewMessage) => ctx.post(m, m.hidden);
  return { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, post };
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
        who: { name: now },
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
  sweepClouds(cc);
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
  // Der Hort hat feste Initiative.
  const targets = [...new Set(ids)].map((id) => find(combat, id)).filter((c) => !c.lair);
  // Erst alles prüfen, dann würfeln: kein halber Wurf bei Ablehnung.
  // Spieler würfeln nur einmal; Neuwurf bleibt der Spielleitung vorbehalten.
  if (v.role === 'player') {
    for (const c of targets) if (c.hidden || c.initiative !== null || !ownedBy(ctx, c, v)) deny();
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
    const expression = withInitiativeEdge(
      ctx,
      unit,
      initiativeExpression({ db: ctx.db, advId: ctx.adv.id }, first!),
    );
    const edge = traitEdge(
      { db: ctx.db, advId: ctx.adv.id },
      first!.tokenId ?? first!.characterId,
      { kind: 'check', field: 'initiative' },
    );
    const roll = edge.note(throwDice(ctx.hand, edge.apply(expression), rng, first!.name));
    for (const c of unit)
      next = patch(next, c.id, ({ swapped: _s, ...x }) => ({ ...x, initiative: roll.total }));
    const sent = ctx.post({
      kind: 'roll',
      text: INITIATIVE_LABEL,
      roll,
      hidden: secret(shown),
      about: shown.tokenId ?? shown.characterId,
      characterName: unit.length > 1 ? baseName(shown.name) : shown.name,
      who: { speaker: shown },
      target: null,
    });
    // Läuft der Kampf schon, steht die Reihenfolge fest.
    const sheetId = first!.characterId ?? first!.tokenId;
    if (sheetId && !combat.active)
      offerReroll({ db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id }, sent, sheetId, roll, {
        initiative: { ids: unit.map((c) => c.id), total: roll.total },
      });
  }
  return { ...next, combatants: sortCombatants(next.combatants) };
}

/** Initiative nachträglich geändert (Marke): nur vor dem Kampf und solange der alte Wert noch gilt. */
export function resettleInitiative(
  { db, rooms, advId }: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>,
  combat: Combat,
  note: InitiativeNote,
  total: number,
): void {
  const ids = new Set(note.ids);
  const unit = combat.combatants.filter((c) => ids.has(c.id));
  if (combat.active || !unit.length || unit.some((c) => c.initiative !== note.total))
    throw new ActionError('rerollGone');
  const combatants = combat.combatants.map((c) =>
    ids.has(c.id) ? { ...c, initiative: total } : c,
  );
  saveCombat(db, rooms, advId, { ...combat, combatants: sortCombatants(combatants) });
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

/** Verschobener Zug fürs Protokoll; nennt nie, hinter wem (der könnte verdeckt sein). */
function logDelay(ctx: CombatCtx, unit: readonly Combatant[]): void {
  const secret = (c: Combatant) => ctx.rooms.combatantSecret(ctx.adv.id, c);
  const shown = unit.find((c) => !secret(c)) ?? unit[0]!;
  const name = unit.length > 1 ? baseName(shown.name) : shown.name;
  ctx.post({
    kind: 'system',
    text: `${name}: Zug verzögert.`,
    i18n: { key: 'logDelay', params: { name } },
    roll: null,
    hidden: secret(shown),
    about: shown.tokenId ?? shown.characterId,
    who: { name: shown },
    characterName: null,
    target: null,
  });
}

/** Zugbeginn der Handelnden: Dauerwirkungen altern, dann Zauberproben zum Halten (Shadowdark). */
function startActing(ctx: CombatCtx, acting: readonly Combatant[]): void {
  const cc = conditionCtx(ctx);
  for (const c of acting) tickCasterBuffs(ctx, c);
  // Je Wirker einmal, auch wenn mehrere seiner Figuren am Zug sind.
  const casters = new Map<string, Combatant[]>();
  for (const c of acting) {
    const as = c.characterId ?? c.tokenId;
    const key = as && casterKeyOf(cc, as);
    if (key) casters.set(key, [...(casters.get(key) ?? []), c]);
  }
  for (const [key, own] of casters) {
    // Verlorene Konzentration lässt sich nur bis zum nächsten eigenen Zug retten.
    lapseOffers(cc, ['focus'], key);
    // Gelöschte Figuren bleiben im Kampfeintrag stehen: dann gilt der Bogen.
    const figure = own.find(
      (c) => c.tokenId && getOne(ctx.db, 'tokens', toToken, c.tokenId, cc.advId),
    );
    // Im Kampf verdeckt: Auch die Probe verriete, wer am Zug ist.
    const secret = own.every((c) => ctx.rooms.combatantSecret(cc.advId, c));
    const post = (m: NewMessage) => cc.post({ ...m, hidden: true });
    focusTurn(secret ? { ...cc, post } : cc, figure?.tokenId ?? key, rng);
  }
}

/** Zugwechsel speichern und alles auslösen, was am Zugbeginn hängt. */
function beginTurn(ctx: CombatCtx, before: Combat, advanced: Advanced, round: number): void {
  const { acting, expired } = advanced;
  // Monster: legendäre Aktionen frisch, Aufladung würfeln.
  const next = monsterTurnStart(ctx, advanced.combat, acting, rng);
  save(ctx, next);
  announceExpired(ctx, next, expired);
  startActing(ctx, acting);
  settleOpenWounds(conditionCtx(ctx), acting, rng, 'awake');
  for (const c of acting) {
    rageTurnStart(conditionCtx(ctx), c.characterId ?? c.tokenId);
    sacredTurnStart(conditionCtx(ctx), c.characterId ?? c.tokenId);
  }
  if (next.round > round) tickIdleAreas(ctx, next);
  // Eigener Zug beginnt: nicht ausgelöster, bereitgehaltener Zauber verfällt.
  const started = new Set(acting.map((c) => c.id));
  for (const c of before.combatants)
    if (started.has(c.id) && c.readied?.spell) lapseReadied(ctx, c);
}

/** Darf der Zug jetzt nach hinten? Liefert, wer dann dran ist, sonst Fehler. */
function planDelay(ctx: TurnCtx, v: Viewer): Advanced {
  const { combat } = ctx.adv;
  if (!combat.active) throw new ActionError('noCombat');
  const cur = combat.combatants.find((c) => c.id === combat.currentId);
  if (v.role === 'player' && (!cur || cur.hidden || !ownedBy(ctx, cur, v))) deny();
  if (!combat.delayTurns) throw new ActionError('delayOff');
  const begun = v.role === 'player' ? turnMembers(combat).find(turnBegun) : undefined;
  if (begun) throw new ActionError('delayBegun', { name: begun.name });
  const secret = (c: Combatant) => v.role === 'player' && ctx.rooms.combatantSecret(ctx.adv.id, c);
  const delayed = delayTurn(combat, (c) => fallenNpc(ctx, c), secret);
  if (!cur || !delayed) throw new ActionError('delayLast');
  return delayed;
}

/** Beendet diese Nachricht den laufenden Zug, und darf der Absender das? */
export function endsTurn(ctx: TurnCtx, v: Viewer, msg: ClientMessage): boolean {
  const { combat } = ctx.adv;
  if (!combat.active) return false;
  if (msg.type === 'combat.delay') return !!planDelay(ctx, v);
  if (msg.type !== 'combat.next' && msg.type !== 'combat.end') return false;
  if (v.role === 'gm') return true;
  const cur = combat.combatants.find((c) => c.id === combat.currentId);
  return msg.type === 'combat.next' && !!cur && !cur.hidden && ownedBy(ctx, cur, v);
}

export function handleCombat(ctx: CombatCtx, msg: CombatMessage): void {
  const v = ctx.conn.viewer;
  const combat = ctx.adv.combat;

  switch (msg.type) {
    case 'combat.start': {
      if (!combat.active) mbFightStart(conditionCtx(ctx), combat);
      const combatants = combat.combatants.map(undelayed);
      const started: Combat = { ...combat, combatants, active: true, round: 0, currentId: null };
      const { combat: next, expired, acting } = advance(started);
      save(ctx, { ...next, round: 1 });
      expireInitiative({ db: ctx.db, rooms: ctx.rooms }, ctx.adv.id);
      announceExpired(ctx, next, expired);
      startActing(ctx, acting);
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
      endFreeBuffs(conditionCtx(ctx));
      // Beschwörungen von höchstens 1 Minute (Spirituelle Waffe) ebenso.
      endCombatSummons(conditionCtx(ctx));
      endBouts(conditionCtx(ctx));
      settleOpenWounds(conditionCtx(ctx), combat.combatants, rng);
      elapseRage(conditionCtx(ctx));
      elapseSacred(conditionCtx(ctx));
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
      if (combat.active) mbFightStart(conditionCtx(ctx), { combatants: added });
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
    case 'combat.swap':
      save(
        ctx,
        swapInitiative(ctx, combat, msg, (c) => ownedBy(ctx, c, v)),
      );
      return;
    case 'combat.next': {
      if (!combat.active) throw new ActionError('noCombat');
      if (v.role === 'player') {
        const cur = combat.combatants.find((c) => c.id === combat.currentId);
        if (!cur || cur.hidden || !ownedBy(ctx, cur, v)) deny();
      }
      const fallen: SkipTurn = (c) => fallenNpc(ctx, c);
      // Zugende: Rettungswürfe gegen Zustände wiederholen, dann Zauberflächen (neue Zustände
      // würfeln erst am nächsten Zugende erneut), dann weiter.
      rollDying(conditionCtx(ctx), combat, rng);
      tickDying(conditionCtx(ctx), combat, rng);
      mbTurnEnd(conditionCtx(ctx), combat, rng);
      for (const c of turnMembers(combat))
        rageTurnEnd(conditionCtx(ctx), c.characterId ?? c.tokenId);
      tickBouts(conditionCtx(ctx), combat);
      const afterSaves = ctx.endTurnAreas(endTurnSaves(conditionCtx(ctx), combat, rng));
      // Beginnt gleich eine Runde, trifft vorher fällige Verstärkung ein; sie handelt erst in ihr.
      const { round } = advanceFrom(combat, afterSaves, fallen).combat;
      const joined = round > combat.round ? ctx.reinforce(afterSaves, round) : afterSaves;
      const known = new Set(afterSaves.combatants.map((c) => c.id));
      const skip: SkipTurn = (c, wraps) => fallen(c, wraps) || (!wraps && !known.has(c.id));
      beginTurn(ctx, joined, advanceFrom(combat, joined, skip), combat.round);
      return;
    }
    case 'combat.delay': {
      const delayed = planDelay(ctx, v);
      logDelay(ctx, turnMembers(combat));
      beginTurn(ctx, combat, delayed, combat.round);
      return;
    }
    case 'combat.lair': {
      const lair = combat.combatants.find((c) => c.lair);
      if (msg.on === !!lair) return;
      if (lair) {
        save(ctx, withoutCombatant(combat, lair.id));
        return;
      }
      if (combat.combatants.length >= MAX_COMBATANTS) throw new ActionError('tooManyCombatants');
      const added: Combatant = {
        id: newId(),
        name: msg.name ?? 'Hort',
        tokenId: null,
        characterId: null,
        // Erst die SL deckt auf, dass der Ort selbst handelt.
        hidden: true,
        initiative: LAIR_INITIATIVE,
        effects: [],
        lair: {},
      };
      save(ctx, { ...combat, combatants: sortCombatants([...combat.combatants, added]) });
      return;
    }
    case 'combat.lairAction':
      save(ctx, useLair(ctx, combat, msg.option));
      return;
    case 'combat.dash': {
      if (!combat.active) throw new ActionError('noCombat');
      const cur = combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur) throw new ActionError('notFound', { what: 'combatant' });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v))) deny();
      if (msg.on === !!cur.dash) return;
      save(ctx, dashed(ctx, combat, cur, msg.on));
      return;
    }
    case 'combat.stand': {
      if (!combat.active) throw new ActionError('noCombat');
      const cur = combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur) throw new ActionError('notFound', { what: 'combatant' });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v))) deny();
      save(ctx, standUp(ctx, combat, cur));
      return;
    }
    case 'combat.standard': {
      if (!combat.active) throw new ActionError('noCombat');
      const cur = combat.combatants.find((c) => c.id === combat.currentId);
      if (!cur) throw new ActionError('notFound', { what: 'combatant' });
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v))) deny();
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
      if (v.role === 'player' && (cur.hidden || !ownedBy(ctx, cur, v))) deny();
      const pushes: Push[] = [];
      const done = maneuver(ctx, combat, cur, msg, (p) => pushes.push(p));
      const target = msg.targetId
        ? getOne(ctx.db, 'tokens', toToken, msg.targetId, ctx.adv.id)
        : undefined;
      const saved =
        (msg.maneuver === 'grapple' || msg.maneuver.startsWith('shove')) &&
        rulesOf(ctx.adv.edition).maneuver === 'save';
      const resisting = saved && target ? combatantOfToken(done, target)?.id : undefined;
      save(ctx, resisting ? consumeStagger(done, new Set([resisting])) : done);
      pushes.forEach(ctx.pushed);
      return;
    }
    case 'combat.economy': {
      if (!combat.active) throw new ActionError('noCombat');
      const c = find(combat, msg.id);
      // Spieler: nur eigene Einträge und nur verbrauchen (nicht zurückholen).
      if (v.role === 'player' && (c.hidden || !msg.used || !ownedBy(ctx, c, v))) deny();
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
      const delayTurns = msg.delayTurns ?? combat.delayTurns;
      const list = combat.combatants;
      if (!groupNpcs && combat.groupNpcs) requireGroupIdle(combat);
      const regrouped =
        groupNpcs === !!combat.groupNpcs
          ? list
          : groupNpcs
            ? groupAlike(ctx, list, new Set(list.map((c) => c.id)))
            : ungroupAll(list);
      const { groupNpcs: _g, turnSeconds: _s, delayTurns: _d, ...rest } = combat;
      save(ctx, {
        ...rest,
        ...keptSettings({ ...rest, groupNpcs, turnSeconds, delayTurns }),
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
      const losesTurn = rulesOf(ctx.adv.edition).surprise === 'loseTurn';
      const combatants = combat.combatants.map((c) => {
        if (!ids.has(c.id)) return c;
        const { surprised: _s, ambushed: _a, ...rest } = c;
        if (!msg.on) return rest;
        return { ...rest, ...(losesTurn ? { surprised: true } : { ambushed: true }) };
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
