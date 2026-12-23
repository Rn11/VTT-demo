import {
  LOOT_MAX,
  addGrapple,
  combatantOf,
  grapplerOf,
  lootFromSheet,
  percentWeaponAttack,
  releaseGrapple,
  type Character,
  type Combat,
  type Combatant,
  type PercentManeuver,
  type SheetItem,
  type Token,
} from '@vtt/shared';
import { setTokenCondition } from './conditions';
import { newId } from './db';
import { linkedTokens } from './hplink';
import { saveLoot } from './loot';
import type { DuelCtx } from './percentCombat';
import { getOne, toScene } from './repo';

/**
 * Folgen gelungener Manöver (Call of Cthulhu, Delta Green): liegend, entwaffnet, festgehalten,
 * losgerissen. Dazu der Zugriff auf den Kampfeintrag einer Seite.
 */

/** Kampfeintrag einer Seite: über ihre Figuren, sonst über den Bogen. */
export function placeOf(
  combat: Combat,
  tokens: readonly Token[],
  sheetId?: string,
): Combatant | undefined {
  if (!combat.active) return undefined;
  const own = tokens.flatMap((t) => combatantOf(combat, t) ?? []);
  return own[0] ?? combat.combatants.find((c) => !!sheetId && c.characterId === sheetId);
}

/** Kampfeintrag ändern; ohne Kampf oder ohne Änderung passiert nichts. */
export function patchPlace(
  ctx: DuelCtx,
  who: { tokens: readonly Token[]; sheetId?: string },
  change: (c: Combatant) => Combatant,
): void {
  const combat = ctx.combat();
  const place = placeOf(combat, who.tokens, who.sheetId);
  const next = place && change(place);
  if (!place || next === place) return;
  ctx.commitCombat({
    ...combat,
    combatants: combat.combatants.map((c) => (c.id === place.id ? next! : c)),
  });
}

/**
 * Was beim Entwaffnen fällt: die zuletzt benutzte Waffe, sonst die erste im Inventar. Ist die Karte
 * voll Beute, fällt nichts und die SL regelt den Rest.
 */
export function heldWeapon(
  ctx: DuelCtx,
  target: Token,
  c: Character | undefined,
  wields?: string,
): SheetItem | undefined {
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  if (!scene || scene.loot.length >= LOOT_MAX) return undefined;
  const armed = c?.items.filter((it) => it.qty > 0 && percentWeaponAttack(c, it)) ?? [];
  return armed.find((it) => it.name === wields) ?? armed[0];
}

/** Waffe vom Bogen nehmen und als offene Beute vor die Figur legen. */
function dropWeapon(
  ctx: DuelCtx,
  target: Token,
  sheet: Character,
  item: SheetItem,
  secret: boolean,
): void {
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  // Hinter „ – “ steht Regeltext oder Notiz der SL: Davon liegt nichts offen herum.
  const note = sheet.ownerPlayerId ? item.note : (item.note.split(' – ')[0] ?? '');
  const [dropped] = lootFromSheet({
    ...sheet,
    values: {},
    items: [{ ...item, qty: 1, note }],
  }).items;
  if (!scene || !dropped) return;
  const items = sheet.items.flatMap((it) =>
    it !== item ? [it] : it.qty > 1 ? [{ ...it, qty: it.qty - 1 }] : [],
  );
  // Gleichartige NSC teilen sich den Bogen: Die anderen behalten ihre Waffe.
  const shared = !sheet.ownerPlayerId && linkedTokens(ctx.db, ctx.advId, sheet.id).length > 1;
  if (!shared) {
    ctx.db
      .prepare('UPDATE characters SET items = ? WHERE id = ?')
      .run(JSON.stringify(items), sheet.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...sheet, items });
  }
  saveLoot(ctx, scene, [
    ...scene.loot,
    {
      id: newId(),
      x: Math.round(target.x),
      y: Math.round(target.y),
      title: dropped.name,
      icon: 'sack',
      state: secret ? 'hidden' : 'open',
      coins: 0,
      items: [{ ...dropped, id: newId() }],
      rev: 1,
    },
  ]);
}

/** Gelungenes Manöver wirken lassen. `target`: beim Losreißen, wer festhält. */
export function applyManeuver(
  ctx: DuelCtx,
  a: {
    maneuver: PercentManeuver;
    from: readonly Token[];
    sheetId: string;
    target: Token;
    targetSheet?: Character;
    weapon?: SheetItem;
    secret: boolean;
  },
): void {
  const conditions = {
    db: ctx.db,
    rooms: ctx.rooms,
    advId: ctx.advId,
    post: (m: Parameters<DuelCtx['post']>[0]) => ctx.post(m),
  };
  switch (a.maneuver) {
    case 'prone':
      setTokenCondition(conditions, a.target.id, 'prone', true);
      return;
    case 'disarm':
      if (a.targetSheet && a.weapon) dropWeapon(ctx, a.target, a.targetSheet, a.weapon, a.secret);
      return;
    case 'hold': {
      const me = placeOf(ctx.combat(), a.from, a.sheetId);
      setTokenCondition(conditions, a.target.id, 'grappled', true);
      // Kampf inzwischen vorbei: Der Zustand bleibt, einen Griff führt niemand mehr.
      if (!me) return;
      ctx.commitCombat(addGrapple(releaseGrapple(ctx.combat(), a.target.id), me.id, a.target.id));
      return;
    }
    case 'escape':
      for (const t of a.from) {
        setTokenCondition(conditions, t.id, 'grappled', false);
        if (grapplerOf(ctx.combat(), t.id)) ctx.commitCombat(releaseGrapple(ctx.combat(), t.id));
      }
  }
}
