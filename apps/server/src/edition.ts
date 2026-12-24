import {
  exhaustionHpClamp,
  exhaustionLevel,
  rulesOf,
  type Combat,
  type Combatant,
  type Edition,
} from '@vtt/shared';
import type { NewMessage } from './actions';
import type { Db } from './db';
import { toAdventure, toCharacter, type AdventureRow } from './repo';
import type { Rooms } from './rooms';

interface EditionCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  commitCombat: (combat: Combat) => void;
  /** Figuren an ihren Bogen angleichen (TP, Höchst-TP). */
  sync: (charId: string) => void;
  post: (m: NewMessage) => unknown;
}

/** Überraschung in die Form des neuen Regelstands: verlorener Zug oder Nachteil auf Initiative. */
function convertSurprise(c: Combatant, edition: Edition): Combatant {
  if (!c.surprised && !c.ambushed) return c;
  const { surprised: _s, ambushed: _a, ...rest } = c;
  return rulesOf(edition).surprise === 'loseTurn'
    ? { ...rest, surprised: true }
    : { ...rest, ambushed: true };
}

/** Erschöpfte Bögen: Höchst-TP ändern sich mit dem Regelstand, TP darüber fallen weg. */
function refreshExhausted(ctx: EditionCtx, edition: Edition): void {
  const rows = ctx.db.prepare('SELECT * FROM characters WHERE adventure_id = ?').all(ctx.advId);
  for (const c of rows.map((r) => toCharacter(r as Parameters<typeof toCharacter>[0]))) {
    if (exhaustionLevel(c.values) === 0) continue;
    const clamp = exhaustionHpClamp(edition, c.values);
    if (Object.keys(clamp).length > 0) {
      const values = { ...c.values, ...clamp };
      ctx.db
        .prepare('UPDATE characters SET data = ? WHERE id = ?')
        .run(JSON.stringify(values), c.id);
      ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, values });
    }
    ctx.sync(c.id);
  }
}

/** Regelstand wechseln (nur SL). Werte auf den Bögen bleiben, nur die Rechnung ändert sich. */
export function setEdition(ctx: EditionCtx, adv: AdventureRow, edition: Edition): void {
  if (adv.edition === edition) return;
  ctx.db.prepare('UPDATE adventures SET edition = ? WHERE id = ?').run(edition, ctx.advId);
  ctx.rooms.broadcastEntity(ctx.advId, 'adventure', toAdventure({ ...adv, edition }));
  if (adv.combat.combatants.some((c) => c.surprised || c.ambushed))
    ctx.commitCombat({
      ...adv.combat,
      combatants: adv.combat.combatants.map((c) => convertSurprise(c, edition)),
    });
  refreshExhausted(ctx, edition);
  // Gefilterte Werte (Rate des Reittiers) hängen am Regelstand.
  ctx.rooms.resyncPlayers(ctx.advId);
  ctx.post({
    kind: 'system',
    text: `Ab jetzt gelten die Regeln von D&D 5e (${edition}).`,
    i18n: { key: 'logEdition', params: { edition } },
    roll: null,
    hidden: false,
    characterName: null,
    target: null,
  });
}
