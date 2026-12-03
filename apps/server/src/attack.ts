import {
  type AttackResult,
  type RollResult,
  type Rng,
  acFromValues,
  attackOutcome,
  critExpression,
  attackD20,
  DiceError,
  parseDice,
  rollDice,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toScene, toToken } from './repo';
import { ActionError } from './actions';
import { sceneTokens, visibilityContext, visibleEntity, type Viewer } from './visibility';

export interface AttackRequest {
  targetIds: string[];
  damage?: string;
  onHit?: { damage?: string };
}

interface AttackCtx {
  db: Db;
  advId: string;
  activeSceneId: string | null;
  viewer: Viewer;
}

const notFound = (): never => {
  throw new ActionError('notFound', { what: 'token' });
};

/** Dummy-Spieler ohne eigene Figuren: sieht nur, was alle Spieler sehen. */
const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };

/**
 * Angriffswurf gegen die Ziele auswerten (RK aus verknüpftem Bogen) und bei Treffer
 * Schaden würfeln (Krit: doppelte Würfel). Spieler dürfen nur sichtbare Figuren angreifen.
 */
export function resolveAttack(
  ctx: AttackCtx,
  roll: RollResult,
  req: AttackRequest,
  rng: Rng,
): AttackResult {
  // Schadensausdruck vorab prüfen, damit ein Tippfehler nicht erst nach dem Wurf auffällt.
  if (req.damage) parseDice(req.damage);
  if (req.onHit?.damage) parseDice(req.onHit.damage);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  // Wen der Spieler angreifen darf: was er sieht (auch Dunkelheit). „Geheim“: für Spieler ohne eigene Sicht unsichtbar
  // (Nebel, versteckt, Dunkelheit); der Angreifer selbst sieht seine Ziele trotzdem.
  const vis = visibilityContext(ctx.activeSceneId, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const die = attackD20(roll);
  const nat = die === 20 ? 20 : die === 1 ? 1 : null;
  const targets = [...new Set(req.targetIds)].map((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? notFound();
    if (!visibleEntity(ctx.viewer, 'token', t, vis)) notFound();
    const c = t.characterId
      ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
      : null;
    const ac = c ? acFromValues(c.values) : null;
    const secret = !visibleEntity(ANY_PLAYER, 'token', t, vis);
    return {
      tokenId: t.id,
      name: t.name,
      ac,
      outcome: die === null ? ('unknown' as const) : attackOutcome(roll.total, nat, ac),
      ...(secret ? { secret: true } : {}),
    };
  });
  const crit = nat === 20;
  const anyHit = targets.some((x) => x.outcome !== 'miss');
  const damage = req.damage && anyHit ? rollDamage(req.damage, crit, rng) : null;
  return { targets, damage, crit };
}

/** Schaden würfeln; Krit mit doppelten Würfeln (zu viele Würfel → normaler Schaden). */
function rollDamage(expression: string, crit: boolean, rng: Rng): RollResult {
  if (crit) {
    try {
      return rollDice(critExpression(expression), rng);
    } catch (err) {
      if (!(err instanceof DiceError)) throw err;
    }
  }
  return rollDice(expression, rng);
}
