import {
  buffSaveTerm,
  effectiveHpMax,
  fortitudeDc,
  hasTrait,
  rollDice,
  saveExpression,
  spendRelentless,
  type Character,
  type DamageType,
  type Rng,
  type Token,
} from '@vtt/shared';
import { auraSaveTerm } from './areas';
import { buffsOf } from './buffs';
import { takeStagger, type ConditionCtx } from './conditions';
import { withEffects } from './effects';
import { editionOf, getOne, toCharacter, toMessage } from './repo';
import { traitEdge } from './traits';

/**
 * Nicht zu Boden gehen (D&D 5e, shared/traits.ts): Durchhaltevermögen und Unerbittlich halten eine
 * Figur einmal je Rast auf 1 TP, Untote Zähigkeit nach einem KO-Rettungswurf. Gerufen aus
 * `token.hpDelta`, bevor die 0 TP gebucht sind; Rücknahme des Schadens stellt den Zähler wieder her.
 */

export interface Blow {
  /** Schaden nach Abwehr, samt dem an temporären TP. */
  damage: number;
  /** Was nach 0 TP übrig bleibt. */
  excess: number;
  /** Schadensarten, die durchkamen. */
  types: readonly DamageType[];
  /** Nachricht des Treffers. */
  source: string | undefined;
}

const wasCritical = (ctx: ConditionCtx, source: string | undefined): boolean => {
  if (!source) return false;
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(source, ctx.advId) as Record<string, unknown> | undefined;
  return !!row && !!toMessage(row).attack?.crit;
};

const isNpc = (t: Token, c: Character): boolean => !t.ownerPlayerId && !c.ownerPlayerId;

function endures(ctx: ConditionCtx, t: Token, c: Character, blow: Blow): boolean {
  const hpMax = effectiveHpMax(editionOf(ctx), c.values);
  const items = spendRelentless(c, { ...blow, hpMax });
  if (!items) return false;
  ctx.db.prepare('UPDATE characters SET items = ? WHERE id = ?').run(JSON.stringify(items), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, items });
  ctx.post({
    kind: 'system',
    text: `${t.name} hält durch: 1 TP statt 0.`,
    i18n: { key: 'logRelentless', params: { name: t.name } },
    roll: null,
    hidden: isNpc(t, c),
    about: t.id,
    who: { name: t.id },
    characterName: null,
    target: null,
  });
  return true;
}

/** Untote Zähigkeit: KO-Rettungswurf gegen 5 + Schaden; gleißend oder kritisch lässt keinen zu. */
function risesAgain(ctx: ConditionCtx, t: Token, c: Character, blow: Blow, rng: Rng): boolean {
  if (!hasTrait(c, 'undeadFortitude')) return false;
  if (blow.types.includes('radiant') || wasCritical(ctx, blow.source)) return false;
  const dc = fortitudeDc(blow.damage);
  const edge = traitEdge(ctx, t.id, { kind: 'save', ability: 'con' });
  const mode = takeStagger(ctx, t.id) ? 'disadvantage' : 'normal';
  const expression =
    saveExpression(editionOf(ctx), c, 'con', mode) +
    buffSaveTerm(buffsOf(ctx, t.id), 'con') +
    auraSaveTerm(ctx, t.id);
  const roll = edge.note(
    rollDice(edge.apply(withEffects(ctx, t.id, 'save', expression), expression), rng),
  );
  const ok = roll.total >= dc;
  ctx.post({
    kind: 'roll',
    text: `Untote Zähigkeit (KO-Rettung, SG ${dc}): ${t.name} ${ok ? 'behält 1 TP' : 'fällt'}.`,
    i18n: { key: ok ? 'logFortitudeOk' : 'logFortitudeFail', params: { name: t.name, dc } },
    roll,
    hidden: isNpc(t, c),
    about: t.id,
    characterName: t.name,
    who: { speaker: t.id, name: t.id },
    target: null,
  });
  return ok;
}

/** Bleibt die Figur, die dieser Schaden auf 0 TP brächte, bei 1 TP? */
export function standsFast(ctx: ConditionCtx, t: Token, blow: Blow, rng: Rng): boolean {
  const c = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  if (!c) return false;
  return endures(ctx, t, c, blow) || risesAgain(ctx, t, c, blow, rng);
}
