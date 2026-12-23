import {
  EXHAUSTION_DEAD,
  HIT_DICE_TEMPLATES,
  eatRations,
  exhaustionHpClamp,
  exhaustionLevel,
  rollDice,
  saveExpression,
  type Character,
  type Rng,
} from '@vtt/shared';
import { auraSaveTerm } from './areas';
import type { ConditionCtx } from './conditions';
import { exhaustionDeath } from './deathsave';
import { syncTokensFromSheet } from './hplink';
import { getOne, toCharacter } from './repo';

/**
 * Was eine Reise die Bögen kostet (shared/march.ts, shared/supplies.ts): Rationen und
 * Erschöpfung. Wird vor dem Aufbruch ausgewürfelt und mit der Uhr verbucht (rewind.ts), damit
 * Rückgängig und Wiederholen dasselbe Ergebnis haben.
 */
export interface MarchToll {
  food: { characterId: string; days: number }[];
  tired: { characterId: string; levels: number }[];
}

export const hasToll = (t: MarchToll | undefined): t is MarchToll =>
  !!t && t.food.length + t.tired.length > 0;

const sheet = (ctx: ConditionCtx, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

function eat(ctx: ConditionCtx, id: string, days: number): void {
  const c = sheet(ctx, id);
  if (!c) return;
  const { items, missing } = eatRations(c.items, days);
  if (missing < days) {
    ctx.db.prepare('UPDATE characters SET items = ? WHERE id = ?').run(JSON.stringify(items), id);
    ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, items });
  }
  if (missing === 0) return;
  ctx.post({
    kind: 'system',
    text: `${c.name} hat keine Vorräte mehr und bleibt ${missing} Tag(e) ohne Essen.`,
    i18n: { key: 'logTravelHungry', params: { name: c.name, n: missing } },
    roll: null,
    hidden: c.ownerPlayerId === null,
    about: id,
    who: { name: id },
    characterName: null,
    target: null,
  });
}

function tire(ctx: ConditionCtx, id: string, levels: number): void {
  const c = sheet(ctx, id);
  if (!c) return;
  const exhaustion = Math.min(EXHAUSTION_DEAD, exhaustionLevel(c.values) + levels);
  const values = { ...c.values, exhaustion };
  const after = { ...c, values: { ...values, ...exhaustionHpClamp(values) } };
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ?')
    .run(JSON.stringify(after.values), id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', after);
  syncTokensFromSheet(ctx, id);
  exhaustionDeath(ctx, c, after);
}

export function payToll(ctx: ConditionCtx, toll: MarchToll): void {
  for (const { characterId, days } of toll.food) eat(ctx, characterId, days);
  for (const { characterId, levels } of toll.tired) tire(ctx, characterId, levels);
}

/** Kennt der Bogen Erschöpfung und kann er noch marschieren? */
export const canTire = (c: Character): boolean =>
  HIT_DICE_TEMPLATES.has(c.templateId) && !c.conditions.includes('dead');

/** Gewaltmarsch: je Stunde ein Rettungswurf; liefert die gewonnenen Stufen und schreibt ins Protokoll. */
export function rollForcedMarch(
  ctx: ConditionCtx,
  c: Character,
  dcs: readonly number[],
  rng: Rng,
): number {
  const start = exhaustionLevel(c.values);
  const aura = auraSaveTerm(ctx, c.id);
  let level = start;
  const rolls: string[] = [];
  for (const dc of dcs) {
    if (level >= EXHAUSTION_DEAD) break;
    // Neue Stufen erschweren schon den nächsten Wurf.
    const now = { ...c, values: { ...c.values, exhaustion: level } };
    const { total } = rollDice(saveExpression(now, 'con') + aura, rng);
    const ok = total >= dc;
    if (!ok) level += 1;
    rolls.push(`${total}/${dc} ${ok ? '✓' : '✗'}`);
  }
  const params = { name: c.name, rolls: rolls.join(', '), n: level };
  ctx.post({
    kind: 'system',
    text: `Gewaltmarsch, KO-Rettung von ${c.name}: ${params.rolls} – Erschöpfung ${level}.`,
    i18n: { key: 'logTravelForced', params },
    roll: null,
    hidden: c.ownerPlayerId === null,
    about: c.id,
    who: { name: c.id },
    characterName: null,
    target: null,
  });
  return level - start;
}
