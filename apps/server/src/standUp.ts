import type { Combat, Combatant } from '@vtt/shared';
import { ActionError } from './actions';
import type { CombatCtx } from './combat';
import { setTokenCondition } from './conditions';
import { countMove, overLimit, planStand } from './movement';
import { actorId, actorSecret, conditionCtx, onActorScene, ownTokens } from './standard';

/** Aufstehen der Figur am Zug: nimmt „liegend“ weg und zählt die halbe Bewegungsrate als Bewegung. */
export function standUp(base: CombatCtx, combat: Combat, cur: Combatant): Combat {
  const ctx = onActorScene(base, cur);
  const self = ownTokens(ctx, cur).find((t) => t.conditions.includes('prone'));
  if (!self) throw new ActionError('notProne', { name: cur.name });
  const isGm = ctx.conn.viewer.role === 'gm';
  const mctx = { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, combat, isGm };
  const plan = planStand(mctx, self);
  const left = plan ? overLimit(mctx, plan) : null;
  if (left !== null) throw new ActionError('standNoMove', { name: cur.name });
  setTokenCondition(conditionCtx(ctx), self.id, 'prone', false);
  ctx.post({
    kind: 'system',
    text: `${cur.name} steht auf.`,
    i18n: { key: 'logStand', params: { name: cur.name } },
    roll: null,
    hidden: actorSecret(ctx, cur),
    about: actorId(ctx, cur),
    who: { name: cur },
    characterName: null,
    target: null,
  });
  const counted = (plan && countMove(combat, plan)) ?? combat;
  // Gekrochenes ist jetzt abgerechnet.
  return {
    ...counted,
    combatants: counted.combatants.map(({ crawled, ...c }) =>
      c.id === cur.id || crawled === undefined ? c : { ...c, crawled },
    ),
  };
}
