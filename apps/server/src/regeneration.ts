import {
  regenerationOf,
  turnMembers,
  type Character,
  type Combat,
  type Combatant,
  type DamageType,
  type Regeneration,
  type Token,
} from '@vtt/shared';
import { setTokenCondition, type ConditionCtx } from './conditions';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { getAdventure, getOne, toCharacter, toToken } from './repo';
import { saveCombat } from './combat';
import { inSunlight } from './traits';

/**
 * Regeneration (D&D 5e, shared/traits.ts): heilt zu Beginn des eigenen Zugs. Schaden der Art, die sie
 * aussetzt, hinterlässt `regenStop` am Kampfeintrag (nur SL) bis zum nächsten Zugbeginn. Wer auch bei
 * 0 TP regeneriert (Troll), wird nicht übersprungen und stirbt erst, wenn sie dann ausbleibt.
 */

interface DbCtx {
  db: Db;
  advId: string;
}

const sheetOf = (ctx: DbCtx, id: string | null): Character | null =>
  (id && getOne(ctx.db, 'characters', toCharacter, id, ctx.advId)) || null;

const traitOf = (ctx: DbCtx, t: Token): Regeneration | null =>
  regenerationOf(sheetOf(ctx, t.characterId));

/** Kommt die gefallene Figur in ihrem Zug wieder zu sich (oder stirbt erst dann)? */
export const mayRiseAgain = (ctx: DbCtx, t: Token): boolean =>
  !t.conditions.includes('dead') && !!traitOf(ctx, t)?.fromZero;

function figureOf(ctx: DbCtx, c: Combatant): Token | null {
  if (c.tokenId) return getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) ?? null;
  return c.characterId ? (linkedTokens(ctx.db, ctx.advId, c.characterId)[0] ?? null) : null;
}

/** Figuren an einem Bogen teilen sich dessen TP: ein Körper. */
const bodyOf = (t: Token): string => t.characterId ?? t.id;

/** Schaden dieser Arten kam durch: Regeneration der Getroffenen setzt aus; null = nichts zu merken. */
export function stopRegeneration(
  ctx: DbCtx,
  combat: Combat,
  hits: ReadonlyMap<string, readonly DamageType[]>,
): Combat | null {
  if (!combat.active) return null;
  const stopped = new Set(
    [...hits].flatMap(([id, types]) => {
      const t = types.length ? getOne(ctx.db, 'tokens', toToken, id, ctx.advId) : null;
      const stops = t ? (traitOf(ctx, t)?.stops ?? []) : [];
      return t && types.some((x) => stops.includes(x)) ? [bodyOf(t)] : [];
    }),
  );
  const marks = (c: Combatant) => {
    const t = stopped.size && !c.regenStop ? figureOf(ctx, c) : null;
    return !!t && stopped.has(bodyOf(t));
  };
  if (!combat.combatants.some(marks)) return null;
  return {
    ...combat,
    combatants: combat.combatants.map((c) => (marks(c) ? { ...c, regenStop: true } : c)),
  };
}

const OWN_EFFECT = /^regenerat/i;

function report(ctx: ConditionCtx, t: Token, key: 'logRegen' | 'logRegenStop' | 'logRegenDead') {
  const text = {
    logRegen: `${t.name} regeneriert.`,
    logRegenStop: `Regeneration von ${t.name} setzt aus.`,
    logRegenDead: `${t.name} regeneriert nicht und stirbt.`,
  }[key];
  ctx.post({
    kind: 'system',
    text,
    i18n: { key, params: { name: t.name } },
    roll: null,
    hidden: t.ownerPlayerId === null,
    about: t.id,
    who: { name: t.id },
    characterName: null,
    target: null,
  });
}

function regenerate(
  ctx: ConditionCtx,
  c: Combatant,
  t: Token,
  heal: (tokenId: string, amount: number) => void,
): void {
  const trait = traitOf(ctx, t);
  if (!trait || t.hp === null || t.conditions.includes('dead')) return;
  if (t.hp <= 0 && !trait.fromZero) return;
  // Die SL hat sie schon als eigenen Effekt angelegt: nicht doppelt heilen.
  if (t.effects?.some((e) => OWN_EFFECT.test(e.name) && e.mods.turn?.kind === 'heal')) return;
  if (c.regenStop || (trait.sunlight && inSunlight(ctx, t))) {
    if (t.hp > 0) return report(ctx, t, 'logRegenStop');
    setTokenCondition(ctx, t.id, 'dead', true);
    return report(ctx, t, 'logRegenDead');
  }
  if (t.hpMax !== null && t.hp >= t.hpMax) return;
  report(ctx, t, 'logRegen');
  heal(t.id, trait.amount);
}

const firstOf = (ctx: DbCtx, combat: Combat, t: Token): Combatant | undefined =>
  combat.combatants.find((c) => {
    const other = figureOf(ctx, c);
    return !!other && bodyOf(other) === bodyOf(t);
  });

/** Zugbeginn: Wer am Zug ist, regeneriert; danach ist die Aussetzung vorbei. */
export function regenerateTurn(
  ctx: ConditionCtx,
  combat: Combat,
  heal: (tokenId: string, amount: number) => void,
): void {
  if (!combat.active) return;
  const unit = turnMembers(combat);
  const done = new Set<string>();
  for (const c of unit) {
    const t = figureOf(ctx, c);
    if (!t || done.has(bodyOf(t))) continue;
    done.add(bodyOf(t));
    // Mehrere Einträge für denselben Körper: nur der erste heilt, sonst zählte es doppelt.
    if (firstOf(ctx, combat, t)?.id !== c.id) continue;
    regenerate(ctx, c, t, heal);
  }
  if (!unit.some((c) => c.regenStop)) return;
  const now = getAdventure(ctx.db, ctx.advId)?.combat ?? combat;
  const ids = new Set(unit.map((c) => c.id));
  const cleared = now.combatants.map((c): Combatant => {
    if (!ids.has(c.id) || !c.regenStop) return c;
    const { regenStop: _s, ...rest } = c;
    return rest;
  });
  saveCombat(ctx.db, ctx.rooms, ctx.advId, { ...now, combatants: cleared });
}
