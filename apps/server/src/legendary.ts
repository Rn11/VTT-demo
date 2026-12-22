import {
  isOnTurn,
  legendaryInfo,
  legendaryLeft,
  rechargeMin,
  refreshLair,
  refreshLegendary,
  resistLeft,
  rollDice,
  sameOption,
  spendRecharge,
  type Combat,
  type Combatant,
  type Rng,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { CombatCtx } from './combat';
import { combatantSheet, speakerCombatant, type EconomyCtx } from './economy';

/**
 * Monster-Spezialfähigkeiten im Kampf (D&D 5e): Aufladung, legendäre Aktionen und Resistenz.
 * Zustand liegt am Kampfteilnehmer und bleibt SL-Wissen (siehe `stripMonsterState`).
 */

const replace = (combat: Combat, next: Combatant): Combat => ({
  ...combat,
  combatants: combat.combatants.map((c) => (c.id === next.id ? next : c)),
});

/** Zugbeginn: alle Teilnehmer, die jetzt handeln (Gruppe zusammen). */
export function monsterTurnStart(
  ctx: CombatCtx,
  combat: Combat,
  acting: readonly Combatant[],
  rng: Rng,
): Combat {
  return acting.reduce((state, c) => startMonster(ctx, state, c, rng), combat);
}

/**
 * Zugbeginn eines Teilnehmers: legendäre Aktionen frisch, verbrauchte Aufladungen
 * per W6 zurückholen (Wurf nur für die SL im Protokoll).
 */
function startMonster(ctx: CombatCtx, combat: Combat, cur: Combatant, rng: Rng): Combat {
  if (cur.lair) return replace(combat, { ...cur, lair: refreshLair(cur.lair) });
  let next = refreshLegendary(cur);
  if (next.recharge?.length) {
    const left: string[] = [];
    for (const key of next.recharge) {
      const roll = rollDice('d6', rng);
      const ok = roll.total >= (rechargeMin(key) ?? 6);
      if (!ok) left.push(key);
      ctx.post(
        {
          kind: 'roll',
          text: `${key}: ${ok ? 'aufgeladen' : 'lädt noch'}`,
          i18n: { key: ok ? 'logRechargeOk' : 'logRechargeNo', params: { ability: key } },
          roll,
          hidden: true,
          characterName: cur.name,
          who: { speaker: cur },
          target: null,
        },
        true,
      );
    }
    next = { ...next, recharge: left };
    if (!left.length) {
      const { recharge: _r, ...rest } = next;
      next = rest;
    }
  }
  return next === cur ? combat : replace(combat, next);
}

/** Fähigkeit mit Aufladung eingesetzt: am Teilnehmer des Sprechers als verbraucht merken. */
export function markRecharge(
  ctx: EconomyCtx,
  speakerId: string | null | undefined,
  label: string | undefined,
): Combat | undefined {
  if (!speakerId || !label || !ctx.combat.active || rechargeMin(label) === null) return undefined;
  const c = speakerCombatant(ctx, speakerId);
  if (!c) return undefined;
  const next = spendRecharge(c, label);
  return next === c ? undefined : replace(ctx.combat, next);
}

/** Legendäre Aktion: Vorrat prüfen und abbuchen, im Protokoll ankündigen. */
export function useLegendary(ctx: CombatCtx, combat: Combat, id: string, option: string): Combat {
  if (!combat.active) throw new ActionError('noCombat');
  const c = combat.combatants.find((x) => x.id === id);
  if (!c) throw new ActionError('notFound', { what: 'combatant' });
  const econ = { db: ctx.db, advId: ctx.adv.id, combat, isGm: true };
  const info = legendaryInfo(combatantSheet(econ, c)?.values);
  if (!info) throw new ActionError('noLegendary', { name: c.name });
  if (isOnTurn(combat, c)) throw new ActionError('legendaryOwnTurn');
  if (c.surprised) throw new ActionError('surprised', { name: c.name });
  const chosen = info.options.find((o) => o.name.toLowerCase() === option.toLowerCase());
  const cost = chosen?.cost ?? 1;
  if (legendaryLeft(c, info) < cost) throw new ActionError('legendarySpent', { name: c.name });
  const name = chosen?.name ?? option;
  ctx.post({
    kind: 'system',
    text: `${c.name}: legendäre Aktion – ${name}`,
    i18n: { key: 'logLegendary', params: { name: c.name, option: name } },
    roll: null,
    hidden: ctx.rooms.combatantSecret(ctx.adv.id, c),
    about: c.tokenId ?? c.characterId,
    who: { name: c },
    characterName: null,
    target: null,
  });
  return replace(combat, { ...c, legendary: (c.legendary ?? 0) + cost });
}

/** Hortaktion ansagen: nur an der Reihe, einmal je Runde und nie zweimal hintereinander dieselbe. */
export function useLair(ctx: CombatCtx, combat: Combat, option: string): Combat {
  if (!combat.active) throw new ActionError('noCombat');
  const c = combat.combatants.find((x) => x.lair && isOnTurn(combat, x));
  if (!c?.lair) throw new ActionError('lairNotOnTurn');
  if (c.lair.used) throw new ActionError('lairSpent');
  if (sameOption(c.lair.last, option)) throw new ActionError('lairRepeat');
  ctx.post({
    kind: 'system',
    text: `${c.name}: Hortaktion – ${option}`,
    i18n: { key: 'logLair', params: { name: c.name, option } },
    roll: null,
    hidden: ctx.rooms.combatantSecret(ctx.adv.id, c),
    who: { name: c },
    characterName: null,
    target: null,
  });
  return replace(combat, { ...c, lair: { ...c.lair, used: option } });
}

/** Kann die Figur eine misslungene Rettung per legendärer Resistenz bestehen? */
export function canResist(ctx: EconomyCtx, tokenId: string): Combatant | null {
  if (!ctx.combat.active) return null;
  const c = speakerCombatant(ctx, tokenId);
  if (!c) return null;
  return resistLeft(c, combatantSheet(ctx, c)?.values) > 0 ? c : null;
}

/** Legendäre Resistenz der Teilnehmer abbuchen. */
export function spendResist(combat: Combat, combatantIds: readonly string[]): Combat {
  if (!combatantIds.length) return combat;
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      combatantIds.includes(c.id) ? { ...c, legendaryResist: (c.legendaryResist ?? 0) + 1 } : c,
    ),
  };
}
