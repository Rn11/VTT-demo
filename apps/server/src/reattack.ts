import {
  changePool,
  damagedTargets,
  knownMetamagic,
  metaCost,
  savageDice,
  savageRoll,
  seekRoll,
  type AttackResult,
  type Character,
} from '@vtt/shared';
import { ActionError } from './actions';
import { reevaluateAttack } from './attack';
import { writeSheet } from './bardic';
import { saveAttack, type CasterCtx } from './casterFeatures';
import { gone, loadStrike, say, turnKey } from './classFeatures';
import { speakerCombatant } from './economy';
import { handSources, throwDice } from './handDice';
import { requirePool } from './metamagic';
import { editionOf, getOne, toCharacter } from './repo';
import { newReactions } from './reroll';

/** Eigenen Angriff nachträglich ändern: Zielsuchzauber (Metamagie 2024), Wilder Angreifer (Talent). */

const sheetOf = (ctx: CasterCtx, id: string): Character =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? gone();

/** Zauberangriff verfehlt: W20 neu, das neue Ergebnis gilt; danach alles wie bei einem Treffer. */
export function seek(ctx: CasterCtx, messageId: string): void {
  const { msg, attack } = loadStrike(ctx, messageId, false, true);
  const { seek: may, seekNote: note, ...features } = attack.features!;
  if (!may || !note || !msg.roll) return gone();
  const c = sheetOf(ctx, features.as);
  const edition = editionOf(ctx);
  if (!knownMetamagic(edition, c).includes('seeking')) throw new ActionError('metaUnknown');
  const cost = metaCost(edition, 'seeking', 0);
  requirePool(c, 'sorcery', cost, 'Zauberpunkte');
  // Den Schaden gleich mitfragen: Eine zweite Frage verriete den Treffer.
  const thrown = handSources(
    ctx.hand,
    [
      { part: 'attack', expression: '1d20' },
      ...(note.damage ? [{ part: 'damage' as const, expression: note.damage }] : []),
    ],
    ctx.rng,
    c.name,
  );
  const roll = seekRoll(msg.roll, thrown.first, thrown.own) ?? gone();
  const next = reevaluateAttack(
    ctx,
    { ...attack, features },
    roll,
    { ...note, as: c.id },
    ctx.rng,
    thrown.damage,
  );
  const reactions = newReactions(ctx, msg, next, roll, c.id);
  writeSheet(ctx, c, { items: changePool(c, 'sorcery', -cost) });
  ctx.db
    .prepare('UPDATE messages SET roll = ?, attack = ?, reactions = ? WHERE id = ?')
    .run(
      JSON.stringify(roll),
      JSON.stringify(next),
      reactions ? JSON.stringify(reactions) : null,
      msg.id,
    );
  const message = { ...msg, roll, attack: next, reactions };
  ctx.rooms.broadcastMessage(ctx.advId, message);
  const text = `${c.name}: Zielsuchzauber (${cost} Zauberpunkte).`;
  const out = msg.hidden ? { ...ctx, post: hiddenPost(ctx) } : ctx;
  say(out, c, text, 'logMeta_seeking', { name: c.name, n: cost });
  if (note.onHit && damagedTargets(next).length) ctx.rider(message, note.onHit);
}

const hiddenPost =
  (ctx: CasterCtx): CasterCtx['post'] =>
  (m) =>
    ctx.post({ ...m, hidden: true });

/** Waffenwürfel noch einmal werfen, das bessere Ergebnis zählt; einmal je Zug. */
export function savage(ctx: CasterCtx, messageId: string): void {
  const { msg, attack } = loadStrike(ctx, messageId);
  const { savage: may, ...features } = attack.features!;
  const dice = attack.damage && savageDice(attack.damage);
  if (!may || !attack.damage || !dice) return gone();
  const isGm = ctx.viewer.role === 'gm';
  const self = ctx.combat.active ? speakerCombatant({ ...ctx, isGm }, features.as) : undefined;
  // Trägt die SL einen früheren Zug nach, bleibt der laufende unberührt.
  const current = features.turn === turnKey(ctx.combat);
  if (self?.savaged && current && !isGm) throw new ActionError('savageUsed');
  const again = throwDice(ctx.hand, dice, ctx.rng, sheetOf(ctx, features.as).name);
  if (self && current)
    ctx.commitCombat({
      ...ctx.combat,
      combatants: ctx.combat.combatants.map((x) =>
        x.id === self.id ? { ...x, savaged: true } : x,
      ),
    });
  const next: AttackResult = {
    ...attack,
    features,
    damage: savageRoll(attack.damage, again),
  };
  saveAttack(ctx, msg, next);
}
