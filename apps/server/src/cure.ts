import {
  CURE_PICKS,
  curable,
  curesOf,
  exhaustionLevel,
  type Character,
  type ClientMessage,
  type Combat,
  type Condition,
  type CurePick,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { figuresOf } from './breaks';
import { forgetConcentrationEffect } from './concentration';
import { combatantOf, liftCondition, type ConditionCtx } from './conditions';
import { healSource, spellName } from './heal';
import { nameFor } from './knowledge';
import { getOne, toCharacter, toToken } from './repo';
import { writeValues } from './sdDying';
import type { Viewer } from './visibility';

/**
 * Zauber, die Zustände beenden (Regeln: shared/cures.ts): Schwache und Vollständige Genesung mit
 * eigener Aktion `spell.cure`, Heilung und Massen-Heilung beim Gutschreiben der Punkte.
 */

/** Zustand samt Effekten im Kampf und Eintrag an der Konzentration beenden; liefert den Kampfstand. */
export function cureCondition(
  ctx: ConditionCtx,
  combat: Combat,
  tokenId: string,
  condition: Condition,
): Combat {
  const linked = figuresOf(ctx, tokenId);
  forgetConcentrationEffect(
    ctx,
    linked.map((t) => t.id),
    condition,
  );
  liftCondition(ctx, tokenId, condition);
  const c = combatantOf(ctx, combat, tokenId);
  const effects = c?.effects.filter((e) => e.condition !== condition);
  if (!c || effects!.length === c.effects.length) return combat;
  return {
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === c.id ? { ...x, effects: effects! } : x)),
  };
}

type CureMessage = Extract<ClientMessage, { type: 'spell.cure' }>;

const CURE_TEXT: Record<CurePick, string> = {
  blinded: 'blind',
  paralyzed: 'gelähmt',
  poisoned: 'vergiftet',
  charmed: 'bezaubert',
  exhaustion: 'Erschöpfung',
};

/** Wirkt der Zauber hier? Geprüft, bevor er etwas kostet. */
export function planCure(
  ctx: ConditionCtx & { viewer: Viewer },
  caster: Character | null,
  msg: CureMessage,
  targetId: string,
): (combat: Combat) => Combat {
  const picks = curesOf(msg.label);
  // Spieler: nur, was der eigene Bogen kann.
  const known = ctx.viewer.role === 'gm' || !!healSource(caster, spellName(msg.label));
  if (!picks?.includes(msg.pick) || !known) throw new ActionError('forbidden');
  const t = getOne(ctx.db, 'tokens', toToken, targetId, ctx.advId)!;
  const sheet = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  if (!curable([msg.pick], t.conditions, sheet?.values).length)
    throw new ActionError('cureNothing', { name: nameFor(ctx.viewer, t) });
  return (combat) => {
    announceCure(ctx, t, msg.pick, msg.hidden);
    if (msg.pick !== 'exhaustion') return cureCondition(ctx, combat, t.id, msg.pick);
    writeValues(ctx, sheet!.id, { exhaustion: exhaustionLevel(sheet!.values) - 1 });
    return combat;
  };
}

function announceCure(ctx: ConditionCtx, t: Token, pick: CurePick, hidden = false): void {
  const down = pick === 'exhaustion';
  ctx.post({
    kind: 'system',
    text: down
      ? `${t.name}: eine Stufe Erschöpfung weniger.`
      : `${t.name} ist nicht mehr ${CURE_TEXT[pick]}.`,
    i18n: { key: `logCure_${pick}`, params: { name: t.name } },
    roll: null,
    hidden: hidden || ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id }),
    about: t.id,
    who: { name: t.id },
    characterName: null,
    target: null,
  });
}

/** Heilung, Massen-Heilung: Was der Zauber neben den Wunden beendet. */
export const cureWithHeal = (
  ctx: ConditionCtx,
  combat: Combat,
  targets: readonly Token[],
  ends: readonly Condition[],
): Combat =>
  targets.reduce(
    (state, t) =>
      ends
        .filter((c) => t.conditions.includes(c))
        .reduce((s, c) => {
          const pick = CURE_PICKS.find((p) => p === c);
          if (pick) announceCure(ctx, t, pick);
          return cureCondition(ctx, s, t.id, c);
        }, state),
    combat,
  );
