import {
  DEATH_TIMER_KEY,
  STABILIZE_DC,
  adjacent,
  checkOutcome,
  deathTimer,
  deathTimerExpression,
  metersPerCell,
  nameUnknown,
  sdDying,
  turnMembers,
  applyAdvantage,
  type Character,
  type CheckOutcome,
  type CheckResult,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Message,
  type Rng,
  type RollResult,
  type Token,
} from '@vtt/shared';
import { throwDice, type Hand } from './handDice';
import { ActionError, type NewMessage } from './actions';
import { lapseOffers, offerReroll } from './reroll';
import { resettleStabilize } from './deathsave';
import { setSheetCondition, type ConditionCtx } from './conditions';
import { linkedTokens, sheetNumber, syncTokensFromSheet } from './hplink';
import { nameFor } from './knowledge';
import { checkWithEffects } from './effects';
import { getOne, toCharacter, toScene, toToken } from './repo';
import { buffTargets } from './save';
import type { Viewer } from './visibility';

/**
 * Sterben in Shadowdark (Regeln: shared/sd-dying.ts). Automatisch nur für Spielercharaktere; setzt
 * die SL den Zustand „im Sterben“ von Hand, läuft die Uhr auch für NSC (Meldungen nur an die SL).
 */

const SYSTEM = 'shadowdark';

const load = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

export function writeValues(ctx: ConditionCtx, id: string, values: Character['values']): void {
  const c = load(ctx, id);
  if (!c) return;
  const next = { ...c.values, ...values };
  ctx.db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(next), id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, values: next });
}

export const base = (c: Character) => ({
  hidden: c.ownerPlayerId === null,
  about: c.id,
  target: null,
});

export function announce(
  ctx: ConditionCtx,
  c: Character,
  key: string,
  text: string,
  params: Record<string, string | number> = {},
): void {
  ctx.post({
    ...base(c),
    kind: 'system',
    text: `${c.name} ${text}`,
    i18n: { key, params: { ...params, name: c.name } },
    roll: null,
    characterName: null,
    who: { name: c.id },
  });
}

function postRoll(
  ctx: ConditionCtx,
  c: Character,
  roll: RollResult,
  key: string,
  text: string,
  n?: number,
): Message | undefined {
  return ctx.post({
    ...base(c),
    kind: 'roll',
    text,
    i18n: { key, params: n === undefined ? {} : { n } },
    roll,
    characterName: c.name,
    who: { speaker: c.id },
  });
}

function startDying(ctx: ConditionCtx, c: Character): void {
  writeValues(ctx, c.id, { [DEATH_TIMER_KEY]: '' });
  setSheetCondition(ctx, c.id, 'unconscious', true);
  setSheetCondition(ctx, c.id, 'dying', true);
  announce(ctx, c, 'sdDying', 'bricht zusammen und liegt im Sterben.');
}

/** Nicht mehr im Sterben; `awake` = auch wieder bei Bewusstsein. */
function stopDying(ctx: ConditionCtx, id: string, awake: boolean): void {
  writeValues(ctx, id, { [DEATH_TIMER_KEY]: '' });
  setSheetCondition(ctx, id, 'dying', false);
  if (awake) setSheetCondition(ctx, id, 'unconscious', false);
}

/** Stabilisiert: bewusstlos ohne Uhr, ihr letzter Wurf zählt nicht mehr. */
function steady(ctx: ConditionCtx, id: string): void {
  stopDying(ctx, id, false);
  lapseOffers(ctx, ['clock'], id);
}

function die(ctx: ConditionCtx, id: string): void {
  stopDying(ctx, id, false);
  setSheetCondition(ctx, id, 'dead', true);
}

/** Nach einer TP-Änderung: fällt, wird im Liegen getroffen oder kommt wieder zu sich. */
export function sdAfterHp(
  ctx: ConditionCtx,
  charId: string,
  before: number | null,
  /** Schaden an den TP; 0 = Heilung. */
  damage: number,
): void {
  const c = load(ctx, charId);
  if (c?.templateId !== SYSTEM || !c.ownerPlayerId || before === null) return;
  const after = sheetNumber(c.values['hp']);
  if (after === null) return;
  if (after !== before || damage > 0) lapseOffers(ctx, ['clock'], charId);
  if (c.conditions.includes('dead')) return;
  if (after > 0) {
    if (before <= 0 || sdDying(c)) stopDying(ctx, c.id, true);
    return;
  }
  if (before > 0) return startDying(ctx, c);
  if (damage <= 0) return;
  // Wer stabil lag, stirbt wieder; wer schon stirbt, verliert eine Runde.
  if (!sdDying(c)) return startDying(ctx, c);
  const left = deathTimer(c);
  if (left === null) return;
  if (left > 1) return writeValues(ctx, c.id, { [DEATH_TIMER_KEY]: left - 1 });
  die(ctx, c.id);
  announce(ctx, c, 'logWoundDead', 'ist tot.');
}

/** Heilung von Hand (Bogen, Figur): Wer im Sterben oder bewusstlos bei 0 TP lag, wacht sofort auf. */
export function sdAfterTyped(ctx: ConditionCtx, charId: string, before: number | null): void {
  const c = load(ctx, charId);
  const after = sheetNumber(c?.values['hp']);
  if (c?.templateId !== SYSTEM || after === null || after <= Math.max(0, before ?? 0)) return;
  if (c.conditions.includes('dead')) return;
  // NSC liegen nur im Sterben, wenn die SL sie so markiert hat.
  if (sdDying(c) || (c.ownerPlayerId && before !== null && before <= 0))
    stopDying(ctx, charId, true);
}

/** Zurückgenommener Schaden: Zustände stimmen meist schon; die Uhr lief seither womöglich weiter. */
export function sdAfterUndo(
  ctx: ConditionCtx,
  c: Character,
  before: number,
  /** Genau der alte Stand: Zustände sind schon wie vorher (auch stabil bei 0 TP). */
  exact: boolean,
): void {
  if (c.templateId !== SYSTEM) return;
  const up = (sheetNumber(c.values['hp']) ?? 0) > 0;
  if (!up && exact) return;
  // Seit dem zurückgenommenen Treffer gestorben.
  if (up && before <= 0 && c.conditions.includes('dead')) {
    setSheetCondition(ctx, c.id, 'dead', false);
    stopDying(ctx, c.id, true);
  } else if (up === sdDying(c)) sdAfterHp(ctx, c.id, before, 0);
  else if (up && deathTimer(c) !== null) writeValues(ctx, c.id, { [DEATH_TIMER_KEY]: '' });
}

/** Eine Runde im Sterben: erst die Uhr würfeln, danach W20 und eine Runde weniger. */
function dyingRound(ctx: ConditionCtx, c: Character, rng: Rng, hand?: Hand): void {
  // Von Hand geheilt (Bogen, Figur): wieder wach.
  if ((sheetNumber(c.values['hp']) ?? 0) > 0) return stopDying(ctx, c.id, true);
  const left = deathTimer(c);
  if (left === null) {
    const roll = throwDice(hand, deathTimerExpression(c), rng, c.name);
    const n = Math.max(1, roll.total);
    writeValues(ctx, c.id, { [DEATH_TIMER_KEY]: n });
    postRoll(ctx, c, roll, 'sdDeathTimer', `Sterbeuhr – noch ${n} Runden`, n);
    return;
  }
  const roll = throwDice(hand, '1d20', rng, c.name);
  if (roll.total === 20) {
    rise(ctx, c.id);
    postRoll(ctx, c, roll, RISE.i18n.key, RISE.text);
    return;
  }
  const rest = left - 1;
  if (rest > 0) writeValues(ctx, c.id, { [DEATH_TIMER_KEY]: rest });
  else die(ctx, c.id);
  const sent = rest
    ? postRoll(ctx, c, roll, 'sdDeathTick', `Sterbeuhr – noch ${rest} Runden`, rest)
    : postRoll(ctx, c, roll, 'sdDeathDead', 'Sterbeuhr – abgelaufen, tot.');
  offerReroll(ctx, sent, c.id, roll, { clock: rest });
}

const RISE = {
  text: 'Sterbeuhr – natürliche 20, wieder auf den Beinen mit 1 TP!',
  i18n: { key: 'sdDeathRise', params: {} },
};

function rise(ctx: ConditionCtx, id: string): void {
  writeValues(ctx, id, { hp: 1 });
  stopDying(ctx, id, true);
  syncTokensFromSheet(ctx, id);
}

/**
 * Glücksmarke auf den Wurf der Sterbeuhr: Nur eine natürliche 20 ändert etwas (null = nichts).
 * `rest`: Stand der Uhr nach dem alten Wurf, 0 = daran gestorben.
 */
export function resettleClock(
  ctx: ConditionCtx,
  charId: string,
  rest: number,
  total: number,
): Pick<NewMessage, 'text' | 'i18n'> | null {
  const c = load(ctx, charId);
  const same = c && (rest ? sdDying(c) && deathTimer(c) === rest : c.conditions.includes('dead'));
  if (!same || (sheetNumber(c.values['hp']) ?? 0) > 0) throw new ActionError('rerollGone');
  if (total !== 20) return null;
  setSheetCondition(ctx, charId, 'dead', false);
  rise(ctx, charId);
  return RISE;
}

export const sheetIdOf = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, c: Combatant): string | null =>
  c.characterId ??
  (c.tokenId
    ? (getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId)?.characterId ?? null)
    : null);

/** Zugende: Sterbeuhr der Figuren am Zug. */
export function tickDying(ctx: ConditionCtx, combat: Combat, rng: Rng): void {
  const ids = new Set(turnMembers(combat).flatMap((c) => sheetIdOf(ctx, c) ?? []));
  for (const id of ids) {
    const c = load(ctx, id);
    if (c && sdDying(c)) dyingRound(ctx, c, rng);
  }
}

/** Knopf außerhalb des Kampfs: eine Runde vergeht. */
export function passDyingRound(
  ctx: ConditionCtx,
  c: Character,
  combat: Combat,
  rng: Rng,
  hand?: Hand,
): void {
  if (!sdDying(c)) throw new ActionError('notDying', { name: c.name });
  if (combat.active && combat.combatants.some((x) => sheetIdOf(ctx, x) === c.id))
    throw new ActionError('deathTimerAuto');
  dyingRound(ctx, c, rng, hand);
}

export interface AidCtx extends Omit<ConditionCtx, 'post'> {
  viewer: Viewer;
  activeSceneId: string | null;
  rng: Rng;
  hand?: Hand | undefined;
  post: (m: NewMessage) => Message;
  planAction: (as: string) => () => void;
  /** Misslungenen Versuch für die Glücksmarke merken. */
  noteFailure: (m: Message, characterId: string, targetSheetId: string) => void;
}

export const UNABLE = ['unconscious', 'paralyzed', 'stunned', 'dead', 'dying'] as const;

/** Steht eine Figur des Helfers direkt neben dem Sterbenden? */
export function requireBeside(ctx: AidCtx, helper: Character, target: Token): void {
  if (ctx.viewer.role === 'gm') return;
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  const here = linkedTokens(ctx.db, ctx.advId, helper.id).filter(
    (t) => t.sceneId === target.sceneId,
  );
  // Ohne Figur auf der Karte (Theater im Kopf) entscheidet der Tisch.
  if (!scene || !here.length || here.some((t) => adjacent(t, target, scene.gridSize))) return;
  const cell = metersPerCell(scene);
  const dist = Math.min(
    ...here.map((t) => Math.hypot(t.x - target.x, t.y - target.y) / scene.gridSize),
  );
  throw new ActionError('outOfReach', {
    name: nameFor(ctx.viewer, target),
    dist: Math.round(dist * cell * 10) / 10,
    reach: cell,
  });
}

/** Sterbende Figur stabilisieren: Intelligenz gegen SG 15. */
export function stabilize(
  ctx: AidCtx,
  msg: Extract<ClientMessage, { type: 'death.stabilize' }>,
): void {
  const helper = load(
    ctx,
    getOne(ctx.db, 'tokens', toToken, msg.as, ctx.advId)?.characterId ?? msg.as,
  );
  if (!helper) throw new ActionError('notFound', { what: 'character' });
  // Verborgenes, Nebel, andere Szene: gilt für Spieler als nicht vorhanden.
  buffTargets(ctx, [msg.targetId]);
  const target = getOne(ctx.db, 'tokens', toToken, msg.targetId, ctx.advId);
  if (!target) throw new ActionError('notFound', { what: 'token' });
  const dying = target.characterId ? load(ctx, target.characterId) : null;
  if (!dying || !sdDying(dying))
    throw new ActionError('notDying', { name: nameFor(ctx.viewer, target) });
  if (UNABLE.some((x) => helper.conditions.includes(x))) throw new ActionError('forbidden');
  requireBeside(ctx, helper, target);
  const payAction = ctx.planAction(msg.as);
  const mode = msg.advantage ?? 'normal';
  const plan = helper.templateId === SYSTEM ? checkWithEffects(ctx, helper, 'int', mode) : null;
  const roll = throwDice(
    ctx.hand,
    plan?.expression ?? applyAdvantage('1d20', mode),
    ctx.rng,
    helper.name,
  );
  const outcome = checkOutcome(roll.total, STABILIZE_DC, null);
  // Unbekannte NSC bleiben unbekannt.
  const name = nameUnknown(target) ? '?' : target.name;
  const check: CheckResult = {
    templateId: SYSTEM,
    field: 'int',
    aid: name,
    dc: STABILIZE_DC,
    targets: [
      {
        characterId: helper.id,
        name: helper.name,
        outcome,
        roll,
        ...(helper.ownerPlayerId ? {} : { secret: true as const }),
      },
    ],
  };
  const sent = ctx.post({
    kind: 'chat',
    text: `Stabilisieren: ${name}`,
    roll: null,
    hidden: helper.ownerPlayerId === null,
    characterName: null,
    target: null,
    check,
    sceneId: target.sceneId,
    about: [target.id, helper.id],
  });
  payAction();
  if (outcome === 'success') steady(ctx, dying.id);
  else ctx.noteFailure(sent, helper.id, dying.id);
}

/** Marke auf einen misslungenen Versuch (D&D 5e: Heilkunde); nur, solange die Figur noch stirbt. */
export function resettleAid(ctx: ConditionCtx, targetSheetId: string, total: number): CheckOutcome {
  const dying = load(ctx, targetSheetId);
  if (dying?.templateId === 'dnd5e') return resettleStabilize(ctx, dying, total);
  if (!dying || !sdDying(dying)) throw new ActionError('rerollGone');
  const outcome = checkOutcome(total, STABILIZE_DC, null);
  if (outcome === 'success') steady(ctx, dying.id);
  return outcome;
}
