import {
  AID_AT,
  CARE_AT,
  CARE_DAY,
  CARE_DAYS,
  DEATH_STABILIZE_DC,
  DYING,
  STEADY,
  adjacent,
  aidHeals,
  aidProblem,
  checkOutcome,
  fieldNumber,
  healersKit,
  percentSkill,
  percentSystem,
  timeParts,
  type AidKind,
  type Character,
  type CheckResult,
  type ClientMessage,
  type Combat,
  type Message,
  type PercentSystem,
  type RollResult,
  type Rng,
  effectTarget,
  effectTens,
  withTens,
} from '@vtt/shared';
import { checkWithEffects, effectsOf } from './effects';
import { throwDice, type Hand } from './handDice';
import { ActionError, type NewMessage } from './actions';
import { stabilizeDeath } from './deathsave';
import { loadTime } from './gametime';
import { linkedTokens, sheetNumber, syncTokensFromSheet } from './hplink';
import { hpSnapshot, rememberHpUndo } from './hpUndo';
import { loadSheet, writeSheet } from './madness';
import { getOne, toScene } from './repo';
import { lapseTreatment } from './reroll';
import { sheetIdOf } from './sdDying';
import { sheetHpChange, type TypedHpCtx } from './typedHp';
import type { Viewer } from './visibility';
import { woundAfterHp } from './wounds';

/**
 * Erste Hilfe, Medizin (Call of Cthulhu, Delta Green), Heilkunde und Heilerausrüstung (D&D 5e) am
 * Verletzten. Regeln: shared/aid.ts. Spieler helfen Spielercharakteren, die SL auch ihren Figuren.
 */

/** Zum Nachrechnen, wenn der Wurf forciert oder mit Glück verbessert wird (nur Server). */
export interface TreatNote {
  targetId: string;
  kind: AidKind;
}

export interface TreatCtx extends TypedHpCtx {
  viewer: Viewer;
  combat: Combat;
  rng: Rng;
  hand?: Hand | undefined;
  planAction: (as: string) => () => void;
  /** Gegenstand verbrauchen (wirft ohne Vorrat). */
  spendItem: (characterId: string, item: string) => void;
  /** Prozentwurf: Haken, Forcieren, Glück. */
  percentRolled: (
    m: Message,
    characterId: string,
    roll: RollResult,
    target: number,
    note: TreatNote,
  ) => void;
  /** Misslungene Heilkunde für die Inspiration merken. */
  noteFailure: (m: Message, characterId: string, targetSheetId: string) => void;
}

type HealCtx = Pick<
  TreatCtx,
  'db' | 'rooms' | 'advId' | 'post' | 'authorId' | 'activeSceneId' | 'rng' | 'combat'
>;
type Values = Character['values'];

const isHidden = (...list: Character[]): boolean => list.some((c) => c.ownerPlayerId === null);

function announce(ctx: HealCtx, helper: Character, c: Character, key: string, text: string): void {
  ctx.post({
    kind: 'system',
    text,
    i18n: { key, params: { name: c.name, helper: helper.name } },
    roll: null,
    hidden: isHidden(helper, c),
    about: [helper.id, c.id],
    characterName: null,
    target: null,
  });
}

/** Stehen beide auf derselben Karte, müssen sie nebeneinander stehen; sonst entscheidet der Tisch. */
function requireBeside(ctx: TreatCtx, helper: Character, target: Character): void {
  if (ctx.viewer.role === 'gm' || helper.id === target.id) return;
  const [mine, theirs] = [helper, target].map((c) => linkedTokens(ctx.db, ctx.advId, c.id));
  if (!mine?.length || !theirs?.length) return;
  // Versteckt heißt außer Reichweite, nicht „ohne Figur“.
  const seen = theirs.filter((t) => !t.hidden);
  const beside = mine.some((a) => {
    if (a.hidden) return false;
    const scene = getOne(ctx.db, 'scenes', toScene, a.sceneId, ctx.advId);
    return !!scene && seen.some((b) => b.sceneId === a.sceneId && adjacent(a, b, scene.gridSize));
  });
  if (!beside) throw new ActionError('aidTooFar', { name: target.name });
}

/** TP ändern samt Folgen und Eintrag zum Zurücknehmen; `marks` gehören zur selben Änderung. */
function changeHp(ctx: HealCtx, c: Character, delta: number, marks: (hp: number) => Values): void {
  const before = sheetNumber(c.values['hp']);
  if (before === null) return;
  const max = Math.max(before, sheetNumber(c.values['hpMax'], 1) ?? before);
  const hp = Math.max(Math.min(before, 0), Math.min(max, before + delta));
  const target = sheetHpChange(ctx, c, hp)?.target(hp - before);
  const stand = hpSnapshot(ctx.db, ctx.advId);
  const entry =
    target &&
    ctx.post({
      kind: 'system',
      text: '',
      roll: null,
      hidden: false,
      characterName: null,
      target: null,
      about: target.tokenId,
      hp: { targets: [target], undo: true },
    });
  writeSheet(ctx, c, { hp });
  if (entry) {
    woundAfterHp(ctx, c.id, before, Math.max(0, before - hp), ctx.rng);
    syncTokensFromSheet(ctx, c.id);
  }
  const now = loadSheet(ctx, c.id);
  if (now) writeSheet(ctx, now, marks(hp));
  if (entry) rememberHpUndo(ctx.db, ctx.advId, entry.id, stand);
}

const today = (ctx: HealCtx): number => timeParts(loadTime(ctx).seconds).day;

/** Ergebnis eines Prozentwurfs anwenden. */
function settle(
  ctx: HealCtx,
  system: PercentSystem,
  kind: AidKind,
  helper: Character,
  c: Character,
  total: number,
  target: number,
): void {
  const delta = aidHeals(system, kind, total, target, ctx.rng);
  if (system === 'coc7' && c.values[DYING] === true) {
    // Misslungen: nächste Runde noch einmal.
    if (delta <= 0) return;
    writeSheet(ctx, c, {
      [DYING]: false,
      [STEADY]: true,
      [AID_AT]: sheetNumber(c.values['hp']) ?? 0,
    });
    announce(
      ctx,
      helper,
      c,
      'logAidSteady',
      `${helper.name} hält ${c.name} am Leben. Binnen einer Stunde braucht es Medizin.`,
    );
    return;
  }
  // Aufgehalten, Medizin misslungen: Der nächste Versuch bleibt möglich, sonst gäbe es keinen Ausweg.
  if (delta === 0 && c.values[STEADY] === true) return;
  changeHp(ctx, c, delta, (hp): Values =>
    kind === 'firstAid'
      ? { [AID_AT]: hp }
      : system === 'coc7'
        ? { [CARE_AT]: hp }
        : { [CARE_DAY]: today(ctx) },
  );
}

/** Medizin braucht Ruhe: nicht, solange einer von beiden kämpft. */
function requireCalm(ctx: HealCtx, helper: Character, target: Character, kind: AidKind): void {
  if (kind !== 'medicine') return;
  const { combat } = ctx;
  const fighting = (id: string) =>
    combat.active && combat.combatants.some((x) => sheetIdOf(ctx, x) === id);
  if (fighting(helper.id) || fighting(target.id)) throw new ActionError('aidCombat');
}

function requireTime(ctx: TreatCtx, helper: Character, target: Character, kind: AidKind): void {
  if (kind !== 'medicine') return;
  requireCalm(ctx, helper, target, kind);
  const last = target.templateId === 'deltagreen' ? fieldNumber(target.values[CARE_DAY]) : null;
  // Zurückgestellte Uhr sperrt nicht.
  const passed = last === null ? CARE_DAYS : today(ctx) - last;
  if (passed >= 0 && passed < CARE_DAYS) throw new ActionError('aidWeek');
}

const TEXT: Record<AidKind, string> = {
  firstAid: 'Erste Hilfe',
  medicine: 'Medizin',
  stabilize: 'Stabilisieren',
  kit: 'Heilerausrüstung',
};

function postCheck(
  ctx: TreatCtx,
  helper: Character,
  target: Character,
  kind: AidKind,
  roll: RollResult,
  check: Pick<CheckResult, 'field' | 'dc'>,
  percent: number | null,
): Message {
  return ctx.post({
    kind: 'chat',
    text: `${TEXT[kind]}: ${target.name}`,
    roll: null,
    hidden: isHidden(helper, target),
    characterName: null,
    target: null,
    about: [helper.id, target.id],
    check: {
      templateId: helper.templateId,
      ...check,
      aid: target.name,
      treat: kind,
      targets: [
        {
          characterId: helper.id,
          name: helper.name,
          outcome: checkOutcome(roll.total, check.dc, percent),
          roll,
          ...(percent === null ? {} : { target: percent }),
          ...(helper.ownerPlayerId ? {} : { secret: true as const }),
        },
      ],
    },
  } satisfies NewMessage);
}

/** Rechte am Bogen des Helfers prüft der Aufrufer. */
export function treat(ctx: TreatCtx, msg: Extract<ClientMessage, { type: 'aid.treat' }>): void {
  const { kind } = msg;
  const helper = loadSheet(ctx, msg.as);
  const target = loadSheet(ctx, msg.targetId);
  // Figuren der SL klingen für Spieler wie unbekannte.
  if (!helper || !target || (ctx.viewer.role !== 'gm' && target.ownerPlayerId === null))
    throw new ActionError('notFound', { what: 'character' });
  const problem = aidProblem(helper, target, kind);
  if (problem) throw new ActionError(problem);
  requireBeside(ctx, helper, target);
  requireTime(ctx, helper, target, kind);
  const pay = ctx.planAction(helper.id);

  if (kind === 'kit') {
    ctx.spendItem(helper.id, healersKit(helper)!.name);
    pay();
    stabilizeDeath(ctx, target);
    announce(
      ctx,
      helper,
      target,
      'logAidKit',
      `${helper.name} stabilisiert ${target.name} mit Heilerausrüstung.`,
    );
    return;
  }
  const system = percentSystem(helper.templateId);
  if (!system) {
    const plan = checkWithEffects(ctx, helper, 'medicine', msg.advantage ?? 'normal');
    const roll = plan!.note(throwDice(ctx.hand, plan!.expression, ctx.rng, helper.name));
    const check = { field: 'medicine', dc: DEATH_STABILIZE_DC };
    const sent = postCheck(ctx, helper, target, kind, roll, check, null);
    pay();
    if (roll.total >= DEATH_STABILIZE_DC) stabilizeDeath(ctx, target);
    else ctx.noteFailure(sent, helper.id, target.id);
    return;
  }
  const fx = effectsOf(ctx, helper.id);
  const value = effectTarget(helper.templateId, kind, percentSkill(helper, kind), fx);
  const expression = withTens('d100', effectTens(helper.templateId, kind, 0, fx));
  const roll = {
    ...throwDice(ctx.hand, expression, ctx.rng, helper.name),
    percent: { field: kind },
  };
  lapseTreatment(ctx, target.id);
  const sent = postCheck(ctx, helper, target, kind, roll, { field: kind }, value);
  pay();
  ctx.percentRolled(sent, helper.id, roll, value, { targetId: target.id, kind });
  // Frisch lesen: Der Helfer versorgt womöglich sich selbst und hat gerade einen Haken bekommen.
  settle(ctx, system, kind, helper, loadSheet(ctx, target.id) ?? target, roll.total, value);
}

/**
 * Forcierter oder mit Glück verbesserter Wurf: Gelingt er erst jetzt, wirkt die Hilfe nach. Wirft,
 * wenn es inzwischen nichts mehr zu versorgen gibt; sonst Funktion, die das Ergebnis anwendet.
 */
export function planRetreat(
  ctx: HealCtx,
  helperId: string,
  { targetId, kind }: TreatNote,
  old: number,
): (total: number, target: number) => void {
  const helper = loadSheet(ctx, helperId);
  const c = loadSheet(ctx, targetId);
  const system = c && percentSystem(c.templateId);
  if (!helper || !c || !system) throw new ActionError('percentGone');
  const problem = aidProblem(helper, c, kind);
  // „Schon versorgt“ meint hier den eigenen misslungenen Versuch, außer jemand anderes hat das Sterben aufgehalten.
  if (kind === 'firstAid' && c.values[STEADY] === true) throw new ActionError('percentGone');
  if (problem && problem !== 'aidDone') throw new ActionError('percentGone');
  requireCalm(ctx, helper, c, kind);
  return (total, target) => {
    // Schon gelungen: Ein besserer Grad heilt nicht noch einmal.
    if (old <= target || total > target) return;
    const now = loadSheet(ctx, targetId);
    if (now) settle(ctx, system, kind, helper, now, total, target);
  };
}
