import {
  canAct,
  canShake,
  MELEE_REACH,
  metersPerCell,
  type ClientMessage,
  type Combat,
  type Message,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { figuresOf } from './breaks';
import { combatantOf, endEarly, type ConditionCtx } from './conditions';
import { nameFor } from './knowledge';
import { metersBetween } from './reactionCore';
import type { NewMessage } from './actions';
import { getOne, toScene, toToken } from './repo';
import { buffTargets } from './save';
import type { Viewer } from './visibility';

/**
 * Wachrütteln (Schlaf, Hypnotisches Muster, Schlafodem): Wer direkt daneben steht, beendet die
 * Wirkung mit seiner Aktion. Die SL darf auch ohne Abstand.
 */

export interface ShakeCtx extends ConditionCtx {
  viewer: Viewer;
  activeSceneId: string | null;
  /** Sprecher prüfen (Spieler nur mit eigenem Bogen); Name fürs Protokoll. */
  speaker: (as: string) => string | null;
  /** Aktion prüfen; liefert den bezahlten Kampfstand. */
  spend: (as: string) => Combat;
  /** Verdecktes liest der Auslöser nicht mit. */
  postAsGm: (m: NewMessage) => Message;
}

type ShakeMessage = Extract<ClientMessage, { type: 'condition.shake' }>;

function requireBeside(ctx: ShakeCtx, mine: readonly Token[], t: Token, name: string): void {
  if (ctx.viewer.role === 'gm') return;
  const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  const near = mine.filter((m) => m.sceneId === t.sceneId);
  const reach = scene ? Math.max(MELEE_REACH, metersPerCell(scene)) + 0.01 : 0;
  if (!scene || !near.some((m) => metersBetween(scene)(m, t) <= reach))
    throw new ActionError('shakeTooFar', { name });
}

/** Liefert den neuen Kampfstand (Aufrufer speichert). */
export function shakeAwake(ctx: ShakeCtx, msg: ShakeMessage): Combat {
  const speaker = ctx.speaker(msg.as) ?? '';
  const [targetId] = buffTargets(ctx, [msg.targetId]);
  const target = getOne(ctx.db, 'tokens', toToken, targetId!, ctx.advId)!;
  const mine = figuresOf(ctx, msg.as);
  if (mine.some((m) => m.id === target.id)) throw new ActionError('shakeSelf');
  if (mine.some((m) => !canAct(m.conditions))) throw new ActionError('forbidden');
  requireBeside(ctx, mine, target, speaker);
  const combat = ctx.spend(msg.as);
  const linked = figuresOf(ctx, target.id);
  const effects = combat.active ? combatantOf(ctx, combat, target.id)?.effects : undefined;
  if (!canShake({}, effects) && !linked.some((t) => canShake(t)))
    throw new ActionError('notShakeable', { name: nameFor(ctx.viewer, target) });
  const secret = (t: Token) =>
    ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id });
  const self = mine.find((m) => m.sceneId === target.sceneId) ?? mine[0];
  ctx.postAsGm({
    kind: 'system',
    text: `${speaker} rüttelt ${target.name} wach.`,
    i18n: { key: 'logShake', params: { name: speaker, target: target.name } },
    roll: null,
    hidden: secret(target) || (!!self && secret(self)),
    about: target.id,
    who: { name: self?.id ?? msg.as, target: target.id },
    characterName: null,
    target: null,
  });
  return endEarly(ctx, combat, target.id, (e) => !!e.shake) ?? combat;
}
