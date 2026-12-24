import {
  addGrapple,
  grapplerOf,
  releaseGrapple,
  sizeRank,
  type AttackTarget,
  type Combat,
  type Combatant,
  type HitCondition,
  type OnHitEffect,
  type Message,
  type Token,
} from '@vtt/shared';
import { applyFailedSaves, setTokenCondition, type ConditionCtx } from './conditions';
import { speakerCombatant } from './economy';
import { getOne, toToken } from './repo';

/** Folgen eines Treffers ohne Rettungswurf (Regeln: shared/hit-effect.ts) und Ende solcher Griffe. */

/** „Bis zum Ende seines nächsten Zugs“: Runden zählen am Zugbeginn herunter, das Ende braucht zwei. */
const TIMED_ROUNDS = 2;

const LOG: Readonly<Partial<Record<HitCondition, readonly [string, string]>>> = {
  prone: ['{target} wird umgestoßen (liegend).', 'logHitProne'],
  grappled: ['{name} packt {target}.', 'logGrappleOk'],
  restrained: ['{target} ist festgesetzt.', 'logHitRestrained'],
  poisoned: ['{target} ist vergiftet.', 'logHitPoisoned'],
  frightened: ['{target} ist verängstigt.', 'logHitFrightened'],
  paralyzed: ['{target} ist gelähmt.', 'logHitParalyzed'],
  stunned: ['{target} ist betäubt.', 'logHitStunned'],
  charmed: ['{target} ist bezaubert.', 'logHitCharmed'],
  blinded: ['{target} ist blind.', 'logHitBlinded'],
};

function log(ctx: ConditionCtx, msg: Message, x: AttackTarget, condition: HitCondition): void {
  const entry = LOG[condition];
  if (!entry) return;
  const params = { name: msg.characterName ?? '?', target: x.name };
  ctx.post({
    kind: 'system',
    text: entry[0].replace(/\{(\w+)\}/g, (_m, k: 'name' | 'target') => params[k]),
    i18n: { key: entry[1], params },
    roll: null,
    hidden: msg.hidden || !!x.secret,
    who: { name: msg.masked?.includes('speaker'), target: x.tokenId },
    about: x.tokenId,
    characterName: null,
    target: null,
  });
}

/** Griff eintragen: im Kampf mit SG und mitgehenden Zuständen, sonst nur der Zustand. */
function grip(combat: Combat, self: Combatant | undefined, t: Token, e: OnHitEffect): Combat {
  if (!self) return combat;
  const also = e.conditions.filter((c) => c !== 'grappled' && !t.conditions.includes(c));
  return addGrapple(
    releaseGrapple(combat, t.id),
    self.id,
    t.id,
    e.escapeDc ? { dc: e.escapeDc, also } : undefined,
  );
}

/** Getroffene Ziele bekommen die Folge; liefert den neuen Kampfstand (Aufrufer speichert). */
export function applyHitEffect(
  ctx: ConditionCtx,
  combat: Combat,
  msg: Message,
  as: string | null | undefined,
  effect: OnHitEffect,
): Combat {
  const self =
    combat.active && as ? speakerCombatant({ ...ctx, combat, isGm: true }, as) : undefined;
  const hit = (msg.attack?.targets ?? []).filter(
    (x) => x.outcome === 'hit' || x.outcome === 'crit',
  );
  return hit.reduce((state, x) => {
    const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    if (!t || (effect.maxSize && sizeRank(t.size) > sizeRank(effect.maxSize))) return state;
    const fresh = effect.conditions.filter((c) => !t.conditions.includes(c));
    for (const c of fresh) log(ctx, msg, x, c);
    if (effect.conditions.includes('grappled')) {
      // Wen schon jemand hält, den hält er weiter.
      if (grapplerOf(state, t.id)) return state;
      for (const c of fresh) setTokenCondition(ctx, t.id, c, true);
      return grip(state, self, t, effect);
    }
    if (!effect.until) {
      for (const c of fresh) setTokenCondition(ctx, t.id, c, true);
      return state;
    }
    const lasting = {
      rounds: TIMED_ROUNDS,
      ...(effect.until === 'source' && self ? { until: self.id } : {}),
    };
    return effect.conditions.reduce(
      (s, condition) =>
        condition === 'grappled'
          ? s
          : applyFailedSaves(ctx, s, { condition, ...lasting }, msg.hidden ? '?' : msg.text, [
              t.id,
            ]),
      state,
    );
  }, combat);
}

/** Griff lösen: „gepackt“ und was mit ihm kam, etwa „festgesetzt“. */
export function letGo(ctx: ConditionCtx, combat: Combat, tokenId: string): Combat {
  const also = grapplerOf(combat, tokenId)?.holds?.[tokenId]?.also ?? [];
  for (const c of ['grappled', ...also] as const) setTokenCondition(ctx, tokenId, c, false);
  return releaseGrapple(combat, tokenId);
}

/** Figur am Boden hält niemanden mehr; null = hielt niemanden. */
export function dropGrips(ctx: ConditionCtx, combat: Combat, holderId: string): Combat | null {
  const t = getOne(ctx.db, 'tokens', toToken, holderId, ctx.advId);
  const holder = combat.active
    ? speakerCombatant({ ...ctx, combat, isGm: true }, t?.id ?? holderId)
    : undefined;
  if (!holder?.grapples?.length) return null;
  return holder.grapples.reduce((state, id) => letGo(ctx, state, id), combat);
}
