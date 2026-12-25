import { MB_FIELDS, isMb, mbArmorTier, type AttackResult, type Message } from '@vtt/shared';
import type { ConditionCtx } from './conditions';
import { getOne, toCharacter, toMessage, toToken } from './repo';
import { appliedDamage, fixedDamage } from './appliedDamage';
import { writeValues } from './sdDying';

/**
 * Angewendeter Schaden eines Angriffs in Mörk Borg: Erst jetzt leidet die Rüstung (Krit, Patzer),
 * und am Angriff steht, dass Schild und Omen zu spät kommen. Das Zurücknehmen des Schadens stellt
 * die Rüstung mit dem Bogen wieder her.
 */

type Ctx = Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>;
type Struck = Message & { attack: AttackResult & { mb: NonNullable<AttackResult['mb']> } };

function mbMessage(ctx: Ctx, id: string): Struck | null {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId) as Record<string, unknown> | undefined;
  const m = row && toMessage(row);
  return m?.attack?.mb ? (m as Struck) : null;
}

/** Vor dem Protokolleintrag des Schadens aufrufen: Die Rüstung leidet je Angriff nur einmal. */
export function mbWearArmor(ctx: ConditionCtx, source: string, tokenIds: readonly string[]): void {
  const mb = mbMessage(ctx, source)?.attack.mb;
  if (!mb?.worn || !mb.defender || appliedDamage(ctx, source).length) return;
  const c = getOne(ctx.db, 'characters', toCharacter, mb.defender, ctx.advId);
  const struck = tokenIds.some(
    (id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.characterId === mb.defender,
  );
  const tier = c && isMb(c) ? mbArmorTier(c) : 0;
  if (struck && tier > 0) writeValues(ctx, mb.defender, { [MB_FIELDS.tier]: tier - 1 });
}

/**
 * Am Angriff vermerken, ob sein Schaden gerade angewendet ist (Spieler sehen die Quelle nicht). Von
 * selbst Gebuchtes zählt nicht: Schild und Omen kommen da noch rechtzeitig (booking.ts).
 */
export function mbNoteApplied(ctx: Ctx, source: string | undefined): void {
  const m = source ? mbMessage(ctx, source) : null;
  if (!m) return;
  const applied = fixedDamage(ctx, m.id).length > 0;
  const { applied: was, ...mb } = m.attack.mb;
  if (applied === (was === true)) return;
  const attack: AttackResult = {
    ...m.attack,
    mb: { ...mb, ...(applied ? { applied: true as const } : {}) },
  };
  ctx.db.prepare('UPDATE messages SET attack = ? WHERE id = ?').run(JSON.stringify(attack), m.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...m, attack });
}
