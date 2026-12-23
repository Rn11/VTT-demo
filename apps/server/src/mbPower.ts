import {
  MB_CATASTROPHE_SIDES,
  MB_DR,
  MB_FIELDS,
  attackD20,
  findMbPower,
  isMb,
  mbNumber,
  mbPowerBlock,
  mbTest,
  applyAdvantage,
  rollDice,
  type Character,
  type CheckOutcome,
  type CheckResult,
  type ClientMessage,
  type Combat,
  type MbPowerResult,
  type Message,
  type RollResult,
  type SheetItem,
} from '@vtt/shared';
import { ActionError } from './actions';
import { loadTime } from './gametime';
import { sheetNumber, syncTokensFromSheet } from './hplink';
import { mbAfterHp } from './mbBroken';
import { getOne, toCharacter } from './repo';
import { writeValues } from './sdDying';
import { postEffect, type CastCtx } from './sdMagic';

/**
 * Kräfte aus Schriftrollen (Mörk Borg): Präsenz gegen DR 12. Misslingt es, kostet das 1W2 TP und
 * macht eine Stunde benommen; natürliche 1 oder ein Fehlschlag in diesem Zustand ist eine Katastrophe.
 */

export interface PowerCtx extends Omit<CastCtx, 'noteFailure'> {
  combat: () => Combat;
  noteFailure: (m: Message, characterId: string, note: PowerNote) => void;
}

/** Was ein Omen auf die misslungene Kraft braucht (nur Server, siehe reroll.ts). */
export interface PowerNote {
  item: string;
  as: string;
  hidden?: true;
  /** Verlorene TP und Benommenheit davor. */
  loss: number;
  dizzy: boolean;
  dizzyUntil: number;
}

const HOUR = 3600;
const LOSS_DIE = 2;

interface Settled {
  outcome: CheckOutcome;
  power: MbPowerResult;
  apply: () => void;
}

/** Wurf auswerten; Folgen für TP und Zustände erst nach der Meldung (`apply`). */
function settle(
  ctx: PowerCtx,
  c: Character,
  it: SheetItem,
  note: Pick<PowerNote, 'as' | 'hidden'>,
  roll: RollResult,
  hp: number,
): Settled {
  const natural = attackD20(roll);
  const ok = natural === 20 || (natural !== 1 && roll.total >= MB_DR);
  if (ok) {
    const crit = natural === 20;
    return {
      outcome: 'success',
      power: { name: it.name, ...(crit ? { crit } : {}) },
      apply: () => {
        if (it.roll) postEffect(ctx, it, note.as, crit, note.hidden === true);
      },
    };
  }
  const worse = natural === 1 || c.values[MB_FIELDS.dizzy] === true;
  const loss = ctx.rng(LOSS_DIE);
  return {
    outcome: 'fail',
    power: {
      name: it.name,
      loss,
      ...(worse ? { catastrophe: ctx.rng(MB_CATASTROPHE_SIDES) } : {}),
    },
    apply: () => {
      writeValues(ctx, c.id, {
        hp: Math.max(0, hp - loss),
        [MB_FIELDS.dizzy]: true,
        [MB_FIELDS.dizzyUntil]: loadTime(ctx).seconds + HOUR,
      });
      mbAfterHp(ctx, c.id, hp, loss, ctx.rng, ctx.combat());
      syncTokensFromSheet(ctx, c.id);
    },
  };
}

export function castPower(
  ctx: PowerCtx,
  msg: Extract<ClientMessage, { type: 'spell.check' }>,
  c: Character,
): void {
  const characterName = ctx.speaker(msg.as);
  const it = findMbPower(c, msg.item);
  if (!it) throw new ActionError('notFound', { what: 'spell' });
  const block = mbPowerBlock(c);
  if (block) throw new ActionError(block === 'armor' ? 'mbPowerArmor' : 'mbPowerSpent');
  const payAction = ctx.planAction(msg.as);
  const roll = rollDice(applyAdvantage(mbTest(c, 'presence'), msg.advantage ?? 'normal'), ctx.rng);
  const hidden = Boolean(msg.hidden);
  const hp = sheetNumber(c.values['hp']) ?? 0;
  const note = { item: it.name, as: msg.as, ...(hidden ? { hidden: true as const } : {}) };
  const { outcome, power, apply } = settle(ctx, c, it, note, roll, hp);
  const check: CheckResult = {
    templateId: c.templateId,
    field: 'presence',
    power,
    dc: MB_DR,
    // Bogen und Name eines NSC bleiben bei der SL.
    targets: [
      {
        characterId: c.ownerPlayerId ? c.id : '',
        name: c.ownerPlayerId ? c.name : '',
        outcome,
        roll,
      },
    ],
  };
  const sent = ctx.post({
    kind: 'chat',
    text: `Kraft: ${it.name}`,
    roll: null,
    hidden,
    characterName,
    who: { speaker: msg.as },
    target: null,
    check,
    sceneId: ctx.activeSceneId,
    about: msg.as,
  });
  payAction();
  writeValues(ctx, c.id, { [MB_FIELDS.powersLeft]: mbNumber(c, MB_FIELDS.powersLeft) - 1 });
  apply();
  if (outcome === 'fail')
    ctx.noteFailure(sent, c.id, {
      ...note,
      loss: Math.min(hp, power.loss ?? 0),
      dizzy: c.values[MB_FIELDS.dizzy] === true,
      dizzyUntil: mbNumber(c, MB_FIELDS.dizzyUntil),
    });
}

/** Omen auf eine misslungene Kraft: Folgen zurücknehmen und mit dem neuen Wurf auswerten. */
export function retryPower(
  ctx: PowerCtx,
  characterId: string,
  note: PowerNote,
  roll: RollResult,
): Settled {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  const it = c && isMb(c) ? findMbPower(c, note.item) : null;
  const hp = c ? (sheetNumber(c.values['hp']) ?? 0) : 0;
  // Seither zusammengebrochen oder der Eintrag ist weg: nichts mehr zu retten.
  if (!c || !it || hp <= 0) throw new ActionError('rerollGone');
  const values = {
    hp: hp + note.loss,
    [MB_FIELDS.dizzy]: note.dizzy,
    [MB_FIELDS.dizzyUntil]: note.dizzyUntil || '',
  };
  const before = { ...c, values: { ...c.values, ...values } };
  const settled = settle(ctx, before, it, note, roll, hp + note.loss);
  return {
    ...settled,
    apply: () => {
      writeValues(ctx, c.id, values);
      syncTokensFromSheet(ctx, c.id);
      settled.apply();
    },
  };
}
