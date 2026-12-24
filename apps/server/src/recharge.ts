import { randomInt } from 'node:crypto';
import { rechargeAtDawn, type Rng } from '@vtt/shared';
import { toCharacter } from './repo';
import type { ConditionCtx } from './conditions';
import { updateSavedItems } from './forms';
import { standIns } from './standIn';

/**
 * Morgendämmerung (shared/recharge.ts): Überschreitet die Spielzeit 06:00, würfelt der Server
 * für alle Bögen des Abenteuers die Ladungen magischer Gegenstände nach. Protokoll: Spieler-
 * bögen nur für Besitzer + SL (geflüstert), NSC-Bögen nur für die SL.
 */

const serverRng: Rng = (sides) => randomInt(1, sides + 1);

export function rechargeDawn(ctx: ConditionCtx, dawns: number, rng: Rng = serverRng): void {
  if (dawns <= 0) return;
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? ORDER BY name')
    .all(ctx.advId) as Parameters<typeof toCharacter>[0][];
  const by = standIns(ctx.db, ctx.advId);
  for (const row of rows) {
    const c = toCharacter(row);
    // Abgelegte Ausrüstung (fremde Gestalt) lädt still mit auf.
    updateSavedItems(ctx.db, c.id, (list) => rechargeAtDawn(list, dawns, rng).items);
    const { items, gains } = rechargeAtDawn(c.items, dawns, rng);
    if (!gains.length) continue;
    ctx.db.prepare('UPDATE characters SET items = ? WHERE id = ?').run(JSON.stringify(items), c.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, items: [...items] });
    const list = gains.map((g) => `${g.name} +${g.gained} (${g.uses}/${g.usesMax})`).join(', ');
    ctx.post({
      kind: 'system',
      text: `Morgendämmerung – ${c.name}: ${list} Ladungen.`,
      i18n: { key: 'logDawnRecharge', params: { name: c.name, items: list } },
      roll: null,
      hidden: c.ownerPlayerId === null,
      ...(c.ownerPlayerId
        ? { whisperTo: [c.ownerPlayerId, by.get(c.ownerPlayerId) ?? []].flat() }
        : {}),
      characterName: null,
      target: null,
    });
  }
}
