import {
  CUNNING_RULES,
  cunningCost,
  cunningDc,
  cunningMax,
  type AttackResult,
  type Character,
  type CunningStrike,
  type Message,
} from '@vtt/shared';
import { ActionError } from './actions';
import { postSave, type CasterCtx } from './casterFeatures';
import { say } from './classFeatures';
import { speakerCombatant } from './economy';
import { getOne, toToken } from './repo';
import { buffTargets } from './save';
import { isMovable } from './weaponMastery';

/** Raffinierter Schlag (Regeln: shared/cunning-strike.ts): Wahl prüfen, dann die Wirkungen auslösen. */

const TEXT: Readonly<Record<Exclude<CunningStrike, 'withdraw'>, readonly [string, string]>> = {
  poison: ['Raffinierter Schlag: Gift', 'Cunning Strike: Poison'],
  trip: ['Raffinierter Schlag: Fällen', 'Cunning Strike: Trip'],
  daze: ['Raffinierter Schlag: Irritieren', 'Devious Strike: Daze'],
  knockOut: ['Raffinierter Schlag: Lahmlegen', 'Devious Strike: Knock Out'],
  obscure: ['Raffinierter Schlag: Verdunkeln', 'Devious Strike: Obscure'],
};

/** Übrige Würfel des Hinterhältigen Angriffs; wirft, wenn die Wahl nicht passt. */
export function cunningDice(
  ctx: CasterCtx,
  c: Character,
  attack: AttackResult,
  dice: number,
  picks: readonly CunningStrike[],
): number {
  if (!picks.length) return dice;
  const open = attack.features?.cunning ?? [];
  const left = dice - cunningCost(picks);
  const fits =
    new Set(picks).size === picks.length &&
    picks.length <= cunningMax(c) &&
    picks.every((k) => open.includes(k)) &&
    left > 0;
  if (!fits) throw new ActionError('cunningPick');
  // Sieht der Schurke das Ziel nicht mehr, gäbe es keinen Rettungswurf: vor dem Buchen prüfen.
  if (picks.some((k) => CUNNING_RULES[k].save)) buffTargets(ctx, [attack.targets[0]!.tokenId]);
  const target = getOne(ctx.db, 'tokens', toToken, attack.targets[0]!.tokenId, ctx.advId);
  if (picks.includes('trip') && target && !isMovable(target))
    throw new ActionError('maneuverTooLarge');
  return left;
}

/** Zurückziehen: halbe Bewegungsrate zusätzlich, ohne Gelegenheitsangriffe. */
function withdraw(ctx: CasterCtx, c: Character): void {
  const combat = ctx.currentCombat();
  const isGm = ctx.viewer.role === 'gm';
  const self = combat.active ? speakerCombatant({ ...ctx, combat, isGm }, c.id) : undefined;
  if (self)
    ctx.commitCombat({
      ...combat,
      combatants: combat.combatants.map((x) =>
        x.id === self.id ? { ...x, slip: true, disengage: true } : x,
      ),
    });
  say(ctx, c, `${c.name} zieht sich nach dem Schlag zurück.`, 'logWithdraw', { name: c.name });
}

/** Wirkungen nach dem Schaden: Rettungswürfe des Ziels bzw. Bewegung des Schurken. */
export function applyCunning(
  ctx: CasterCtx,
  c: Character,
  msg: Message,
  picks: readonly CunningStrike[],
  lang: 'de' | 'en' | undefined,
): void {
  const targetId = msg.attack!.targets[0]!.tokenId;
  for (const pick of picks) {
    if (pick === 'withdraw') {
      withdraw(ctx, c);
      continue;
    }
    const { save } = CUNNING_RULES[pick];
    if (!save) continue;
    const { ability, condition, rounds, repeat, fragile, daze } = save;
    postSave(ctx, c, {
      text: TEXT[pick][lang === 'en' ? 1 : 0],
      i18n: { key: `cunning_${pick}`, params: {} },
      hidden: msg.hidden,
      targetIds: [targetId],
      ability,
      dc: cunningDc(c),
      ...(condition ? { condition } : {}),
      ...(fragile ? { fragile, cause: msg.id } : {}),
      ...(daze ? { daze } : {}),
      ...(rounds ? { rounds } : {}),
      ...(repeat ? { repeat } : {}),
    });
  }
}
