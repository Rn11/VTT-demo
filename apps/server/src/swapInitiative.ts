import { holdsFeat, rulesOf, type ClientMessage, type Combat, type Combatant } from '@vtt/shared';
import { ActionError } from './actions';
import { UNABLE } from './classFeatures';
import { sortCombatants, type CombatCtx } from './combat';
import { combatantSheet } from './economy';
import { expireInitiative } from './reroll';
import { getOne, toToken } from './repo';

/**
 * Talent „Wachsam“ (2024): direkt nach dem Initiativewurf mit einem willigen Verbündeten tauschen.
 * Der Tisch erlaubt es bis zum Kampfbeginn; ob der andere will, klärt die Runde selbst.
 */

const isUnable = (ctx: CombatCtx, c: Combatant): boolean => {
  const token = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id) : undefined;
  const sheet = combatantSheet(
    { ...ctx, advId: ctx.adv.id, combat: ctx.adv.combat, isGm: true },
    c,
  );
  return [...(token?.conditions ?? []), ...(sheet?.conditions ?? [])].some((x) =>
    UNABLE.includes(x),
  );
};

/** Steht der Teilnehmer auf der Seite der Spieler? */
function isParty(ctx: CombatCtx, c: Combatant): boolean {
  const token = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id) : undefined;
  const sheet = combatantSheet(
    { ...ctx, advId: ctx.adv.id, combat: ctx.adv.combat, isGm: true },
    c,
  );
  return !!token?.ownerPlayerId || !!sheet?.ownerPlayerId || token?.stance === 'friend';
}

export function swapInitiative(
  ctx: CombatCtx,
  combat: Combat,
  msg: Extract<ClientMessage, { type: 'combat.swap' }>,
  mine: (c: Combatant) => boolean,
): Combat {
  const isGm = ctx.conn.viewer.role === 'gm';
  const find = (id: string): Combatant => {
    const c = combat.combatants.find((x) => x.id === id);
    if (!c || (!isGm && ctx.rooms.combatantSecret(ctx.adv.id, c)))
      throw new ActionError('notFound', { what: 'combatant' });
    return c;
  };
  const self = find(msg.id);
  const ally = find(msg.withId);
  if (!isGm && !mine(self)) throw new ActionError('forbidden');
  const econ = { db: ctx.db, advId: ctx.adv.id, combat, isGm };
  const sheet = combatantSheet(econ, self);
  if (!rulesOf(ctx.adv.edition).initiativeSwap || !sheet || !holdsFeat(sheet.values, 'alert'))
    throw new ActionError('featureMissing');
  if (combat.active || self.initiative === null || self.swapped || isUnable(ctx, self))
    throw new ActionError('swapLate');
  const fits =
    ally.id !== self.id &&
    ally.initiative !== null &&
    // Gruppen und Begleiter haben keinen eigenen Platz.
    !ally.group &&
    !ally.follows &&
    !ally.lair &&
    isParty(ctx, ally) === isParty(ctx, self) &&
    !isUnable(ctx, ally);
  if (!fits) throw new ActionError('swapTarget');
  // Ein Wiederwurf des alten Ergebnisses passt nicht mehr.
  expireInitiative({ db: ctx.db, rooms: ctx.rooms }, ctx.adv.id, [
    self.characterId,
    ally.characterId,
  ]);
  const secret = [self, ally].some((c) => ctx.rooms.combatantSecret(ctx.adv.id, c));
  ctx.post({
    kind: 'system',
    text: `${self.name} tauscht die Initiative mit ${ally.name}.`,
    i18n: { key: 'logSwapInit', params: { name: self.name, target: ally.name } },
    roll: null,
    hidden: secret,
    about: [self, ally].flatMap((c) => c.tokenId ?? c.characterId ?? []),
    who: { name: self, target: ally },
    characterName: null,
    target: null,
  });
  const combatants = combat.combatants.map((c) =>
    c.id === self.id
      ? { ...c, initiative: ally.initiative, swapped: true }
      : c.id === ally.id
        ? { ...c, initiative: self.initiative }
        : c,
  );
  return { ...combat, combatants: sortCombatants(combatants) };
}
