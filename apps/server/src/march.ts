import { withEffects } from './effects';
import { editionOf } from './repo';
import {
  EXHAUSTION_DEAD,
  HIT_DICE_TEMPLATES,
  exhaustionLevel,
  rollDice,
  saveExpression,
  type Character,
  type Rng,
} from '@vtt/shared';
import { auraSaveTerm } from './areas';
import type { ConditionCtx } from './conditions';
import { tire, type TripMeals } from './meals';
import { traitEdge } from './traits';

/**
 * Was eine Reise kostet (shared/march.ts, shared/meals.ts): Rationen und Erschöpfung. Wird vor dem Aufbruch ausgewürfelt und mit der Uhr verbucht (rewind.ts), damit
 * Rückgängig und Wiederholen dasselbe Ergebnis haben.
 */
export interface MarchToll extends TripMeals {
  tired: { characterId: string; levels: number }[];
}

export const hasToll = (t: MarchToll | undefined): t is MarchToll =>
  !!t && t.food.length + t.found + t.tired.length > 0;

/** Erschöpfung verbuchen; gegessen wurde schon mit der Uhr (gametime.ts). */
export function payToll(ctx: ConditionCtx, toll: MarchToll): void {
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
  const edition = editionOf(ctx);
  const edge = traitEdge(ctx, c.id, { kind: 'save', ability: 'con' });
  let level = start;
  const rolls: string[] = [];
  for (const dc of dcs) {
    if (level >= EXHAUSTION_DEAD) break;
    // Neue Stufen erschweren schon den nächsten Wurf.
    const now = { ...c, values: { ...c.values, exhaustion: level } };
    const plain = saveExpression(edition, now, 'con') + aura;
    const { total } = rollDice(edge.apply(withEffects(ctx, c.id, 'save', plain), plain), rng);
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
