import {
  DYING,
  FRESH_WOUND,
  STEADY,
  MAJOR_WOUND,
  fieldNumber,
  hasRight,
  percentSystem,
  rollDice,
  turnMembers,
  woundOf,
  type Character,
  type Combat,
  type Combatant,
  type CheckOutcome,
  type Message,
  type Rng,
  type WoundCheck,
} from '@vtt/shared';
import { setSheetCondition, type ConditionCtx } from './conditions';
import { rollChecks } from './checks';
import { sheetNumber } from './hplink';
import { getAdventure, getOne, toCharacter, toMessage, toPlayer, toToken } from './repo';
import { lapseTreatment } from './reroll';
import { standIns } from './standIn';
import type { Viewer } from './visibility';

/**
 * Wunden in Call of Cthulhu und Delta Green nach einer TP-Änderung: schwere Wunde mit
 * Konstitutionsprobe, Bewusstlosigkeit, Sterben und Tod. Meldungen zu NSC liest nur die SL.
 */

const load = (ctx: ConditionCtx, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

function writeValues(ctx: ConditionCtx, id: string, values: Character['values']): void {
  const c = load(ctx, id);
  if (!c) return;
  const next = { ...c.values, ...values };
  ctx.db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(next), id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, values: next });
}

const base = (c: Character) => ({
  hidden: c.ownerPlayerId === null,
  about: c.id,
  target: null,
});

function announce(ctx: ConditionCtx, c: Character, key: string, text: string): void {
  ctx.post({
    ...base(c),
    kind: 'system',
    text: `${c.name} ${text}`,
    i18n: { key, params: { name: c.name } },
    roll: null,
    characterName: null,
    who: { name: c.id },
  });
}

const LABEL: Record<WoundCheck, { key: string; label: string }> = {
  awake: { key: 'logConAwake', label: 'Bei Bewusstsein bleiben' },
  dying: { key: 'logConDying', label: 'Im Sterben: durchhalten' },
};

/** Sitzt jemand am Tisch, der für diesen Bogen echte Würfel wirft? */
function throwsOwnDice(ctx: ConditionCtx, c: Character): boolean {
  if (!c.ownerPlayerId) return false;
  const seat = standIns(ctx.db, ctx.advId).get(c.ownerPlayerId) ?? c.ownerPlayerId;
  const adv = getAdventure(ctx.db, ctx.advId);
  const player = getOne(ctx.db, 'players', toPlayer, seat, ctx.advId);
  return (
    !!adv &&
    !!player &&
    !player.spectator &&
    hasRight(adv.rights, player.rights, 'ownDice') &&
    ctx.rooms.online(ctx.advId).includes(seat)
  );
}

const SERVER: Viewer = { role: 'gm', gmId: '', name: 'Spielleitung' };

function woundChecks(ctx: ConditionCtx, id: string): Message[] {
  const rows = ctx.db
    .prepare(
      `SELECT * FROM messages WHERE adventure_id = ? AND check_req LIKE '%"wound":%' ORDER BY rowid`,
    )
    .all(ctx.advId) as Record<string, unknown>[];
  return rows
    .map(toMessage)
    .filter((m) => m.check?.wound && m.check.targets.some((x) => x.characterId === id));
}

const isOpen = (m: Message): boolean => m.check!.targets.some((x) => x.outcome === 'pending');

/** Konstitutionsprobe, die der Spieler selbst wirft: steht offen im Protokoll. */
function requestConCheck(ctx: ConditionCtx, c: Character, wound: WoundCheck): void {
  // Eine noch offene gilt auch für diese Wunde.
  if (woundChecks(ctx, c.id).some((m) => m.check!.wound === wound && isOpen(m))) return;
  ctx.post({
    ...base(c),
    kind: 'chat',
    text: LABEL[wound].label,
    roll: null,
    characterName: null,
    check: {
      templateId: c.templateId,
      field: 'con',
      wound,
      targets: [{ characterId: c.id, name: c.name, outcome: 'pending', roll: null }],
    },
  });
}

/** Zählt die Probe noch? Inzwischen geheilt, versorgt oder zurückgenommen: nein. */
function stillCounts(c: Character, wound: WoundCheck): boolean {
  if (c.conditions.includes('dead')) return false;
  const hp = sheetNumber(c.values['hp']) ?? 0;
  return wound === 'dying'
    ? c.values[DYING] === true && hp <= 0
    : c.values[MAJOR_WOUND] === true && hp > 0;
}

const failed = (outcome: CheckOutcome): boolean => outcome === 'fail';

/** Folgen einer misslungenen Konstitutionsprobe. */
export function settleWoundCheck(
  ctx: ConditionCtx,
  id: string,
  wound: WoundCheck,
  outcome: CheckOutcome,
): void {
  const c = load(ctx, id);
  if (!c || !failed(outcome) || !stillCounts(c, wound)) return;
  if (wound === 'awake') setSheetCondition(ctx, id, 'unconscious', true);
  else die(ctx, c);
}

function die(ctx: ConditionCtx, c: Character): void {
  writeValues(ctx, c.id, { [DYING]: false });
  setSheetCondition(ctx, c.id, 'dead', true);
  announce(ctx, c, 'logWoundDead', 'ist tot.');
}

/** Zugende: Was der Spieler bis jetzt nicht geworfen hat, wirft der Server. */
function rollOpenChecks(ctx: ConditionCtx, id: string, rng: Rng, only?: WoundCheck): void {
  const open = woundChecks(ctx, id).filter((m) => isOpen(m) && (!only || m.check!.wound === only));
  for (const m of open) {
    const done = rollChecks({ ...ctx, viewer: SERVER }, m.id, [id], 'normal', rng);
    if (!done) continue;
    ctx.rooms.broadcastMessage(ctx.advId, done.message);
    for (const x of done.rolled) settleWoundCheck(ctx, id, m.check!.wound!, x.outcome);
  }
}

/**
 * Aussitzen geht nicht: Ob jemand wach ist, steht spätestens zu Beginn seines Zugs fest, am Kampfende
 * alles, was noch offen ist.
 */
export function settleOpenWounds(
  ctx: ConditionCtx,
  list: readonly Combatant[],
  rng: Rng,
  only?: WoundCheck,
): void {
  for (const id of new Set(list.flatMap((c) => sheetIdOf(ctx, c) ?? [])))
    rollOpenChecks(ctx, id, rng, only);
}

/** Schwere Wunde zurückgenommen: Die Ohnmacht aus der selbst geworfenen Probe geht mit. */
export function woundAfterUndo(
  ctx: ConditionCtx,
  c: Character,
  wasMajor: boolean,
  /** Beginn der zurückgenommenen Änderung: Ältere Proben gehören zu anderen Wunden. */
  since: number | undefined,
): void {
  if (since === undefined) return;
  if (!wasMajor || c.values[MAJOR_WOUND] === true || (sheetNumber(c.values['hp']) ?? 0) <= 0)
    return;
  const last = woundChecks(ctx, c.id).findLast(
    (m) => m.check!.wound === 'awake' && m.createdAt >= since,
  );
  if (last?.check!.targets.some((x) => failed(x.outcome)))
    setSheetCondition(ctx, c.id, 'unconscious', false);
}

/** W100 gegen Konstitution, offen im Protokoll; null = der Spieler wirft selbst. */
function conCheck(ctx: ConditionCtx, c: Character, rng: Rng, wound: WoundCheck): boolean | null {
  if (throwsOwnDice(ctx, c)) {
    requestConCheck(ctx, c, wound);
    return null;
  }
  const text = LABEL[wound];
  const target = fieldNumber(c.values['con']) ?? 0;
  const roll = rollDice('d100', rng);
  ctx.post({
    ...base(c),
    kind: 'roll',
    text: text.label,
    i18n: { key: text.key, params: {} },
    roll,
    characterName: c.name,
    who: { speaker: c.id },
    target,
  });
  return roll.total === 1 || roll.total <= target;
}

const DG_AWAKE_ABOVE = 2;

/** Wieder über der Schwelle: wach, nicht mehr im Sterben. Tote bleiben tot (SL). */
function recover(ctx: ConditionCtx, c: Character, before: number, after: number): void {
  const limit = c.templateId === 'deltagreen' ? DG_AWAKE_ABOVE : 0;
  if (before > limit || after <= limit) return;
  if (c.values[DYING] === true || c.values[STEADY] === true)
    writeValues(ctx, c.id, { [DYING]: false, [STEADY]: false });
  setSheetCondition(ctx, c.id, 'unconscious', false);
}

export function woundAfterHp(
  ctx: ConditionCtx,
  charId: string,
  before: number | null,
  /** Schaden an den TP; 0 = Heilung. */
  damage: number,
  rng: Rng,
): void {
  const c = load(ctx, charId);
  if (!c || !percentSystem(c.templateId) || before === null) return;
  const after = sheetNumber(c.values['hp']);
  if (after === null) return;
  if (damage <= 0) return recover(ctx, c, before, after);
  writeValues(ctx, c.id, FRESH_WOUND);
  lapseTreatment(ctx, c.id);
  if (c.values[STEADY] === true) {
    writeValues(ctx, c.id, { [STEADY]: false, [DYING]: true });
    announce(ctx, c, 'logWoundDying', 'liegt im Sterben.');
    return;
  }
  if (before <= 0) return;
  const w = woundOf(c, before, after, damage);
  if (w.state === 'dead') {
    setSheetCondition(ctx, c.id, 'dead', true);
    announce(ctx, c, 'logWoundDead', 'ist tot.');
    return;
  }
  if (w.major) {
    writeValues(ctx, c.id, { [MAJOR_WOUND]: true });
    setSheetCondition(ctx, c.id, 'prone', true);
    announce(ctx, c, 'logWoundMajor', 'erleidet eine schwere Wunde und geht zu Boden.');
  }
  if (w.state === 'awake') {
    if (w.major && conCheck(ctx, c, rng, 'awake') === false)
      setSheetCondition(ctx, c.id, 'unconscious', true);
    return;
  }
  // Schon bewusstlos: nichts Neues zu melden.
  if (w.state === 'unconscious' && c.conditions.includes('unconscious')) return;
  setSheetCondition(ctx, c.id, 'unconscious', true);
  if (w.state === 'dying') {
    writeValues(ctx, c.id, { [DYING]: true });
    announce(ctx, c, 'logWoundDying', 'liegt im Sterben.');
  } else announce(ctx, c, 'logWoundOut', 'wird bewusstlos.');
}

function sheetIdOf(ctx: ConditionCtx, c: Combatant): string | null {
  if (c.characterId) return c.characterId;
  return c.tokenId
    ? (getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId)?.characterId ?? null)
    : null;
}

/** Zugende: Wer im Sterben liegt, würfelt gegen Konstitution oder stirbt (Call of Cthulhu). */
export function rollDying(ctx: ConditionCtx, combat: Combat, rng: Rng): void {
  const ids = new Set(turnMembers(combat).flatMap((c) => sheetIdOf(ctx, c) ?? []));
  for (const id of ids) {
    if (load(ctx, id)?.templateId !== 'coc7') continue;
    rollOpenChecks(ctx, id, rng);
    const c = load(ctx, id);
    if (c?.templateId !== 'coc7' || c.values[DYING] !== true) continue;
    // Von Hand geheilt (Bogen, Figur): kein Todeswurf mehr.
    if ((sheetNumber(c.values['hp']) ?? 0) > 0) {
      writeValues(ctx, id, { [DYING]: false });
      continue;
    }
    if (conCheck(ctx, c, rng, 'dying') === false) die(ctx, c);
  }
}
