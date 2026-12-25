import {
  REBUKE_RANGE_M,
  partsTotal,
  reactionSpellItem,
  rebukeDice,
  spellDc,
  targetDamage,
  targetParts,
  type Message,
  type ReactionOffer,
  type Rng,
  type SaveTarget,
  type Token,
} from '@vtt/shared';
import { attacker } from './attack';
import { unseen } from './casterFeatures';
import { spellReactions } from './counterspell';
import {
  expired,
  metersBetween,
  offer,
  payReaction,
  plannedSlot,
  reactor,
  sees,
  store,
  withoutToken,
  type Applied,
  type CastCtx,
  type ReactionCtx,
} from './reactionCore';
import { getOne, toScene, toToken } from './repo';
import { castSpell } from './save';
import { markSlotTurn } from './slotTurn';
import { sceneTokens } from './visibility';

/**
 * Höllischer Tadel (D&D 5e): Wer von einer sichtbaren Kreatur in 18 m verletzt wird, antwortet mit
 * Feuer. Ändert nichts am erlittenen Schaden, darum auch noch möglich, wenn der schon gebucht ist.
 */

/** Verletzer, den die Figur sieht und erreicht. */
function foeInSight(
  ctx: ReactionCtx,
  t: Token,
  as: string,
): { foe: Token; sheet: NonNullable<ReturnType<typeof reactor>> } | null {
  const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  const sheet = scene && reactor(ctx, t, 'rebuke');
  if (!sheet) return null;
  const tokens = sceneTokens(ctx.db, ctx.advId, scene);
  const dist = metersBetween(scene);
  const foe = attacker(ctx, scene, as).tokens.find(
    (y) => y.id !== t.id && dist(t, y) <= REBUKE_RANGE_M && sees(ctx, scene, tokens, t, sheet, [y]),
  );
  return foe ? { foe, sheet } : null;
}

/** Angebote für alle, die `as` gerade verletzt hat. */
export function rebukeOffers(
  ctx: ReactionCtx,
  hurt: readonly string[],
  as: string | null | undefined,
  hidden: boolean,
): ReactionOffer[] {
  if (!ctx.combat.active || !as) return [];
  return hurt.flatMap((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    const found = t && foeInSight(ctx, t, as);
    if (!found || (hidden && found.sheet.ownerPlayerId)) return [];
    return [offer(ctx, 'rebuke', t, found.sheet)];
  });
}

const savedHurt = (m: Message, x: SaveTarget): boolean =>
  !!m.save && !!m.roll && (targetDamage(m.roll.total, m.save, x) ?? 0) > 0;

/** Rettungswurf gegen einen Schadenszauber gefallen: Verletzte dürfen antworten. */
export function withRebukes(
  ctx: ReactionCtx,
  message: Message,
  rolled: readonly SaveTarget[],
): Message {
  const { reactions } = message;
  if (!reactions?.caster) return message;
  const hurt = rolled.filter((x) => savedHurt(message, x)).map((x) => x.tokenId);
  const offers = rebukeOffers(ctx, hurt, reactions.caster, message.hidden);
  if (!offers.length) return message;
  const next = { ...reactions, offers: [...reactions.offers, ...offers] };
  ctx.db
    .prepare('UPDATE messages SET reactions = ? WHERE id = ? AND adventure_id = ?')
    .run(JSON.stringify(next), message.id, ctx.advId);
  return { ...message, reactions: next };
}

/** Kam bei dieser Figur Schaden an (nach Ausweichen, Abwehren …)? */
function wasHurt({ attack, save, ...m }: Message, tokenId: string): boolean {
  const x = attack?.targets.find((y) => y.tokenId === tokenId);
  if (attack && x) return x.outcome !== 'miss' && partsTotal(targetParts(attack, x)) > 0;
  const y = save?.targets.find((z) => z.tokenId === tokenId);
  return !!y && savedHurt({ ...m, attack, save } as Message, y);
}

export function castRebuke(ctx: CastCtx, a: Applied, wanted: number | undefined, rng: Rng): void {
  const as = a.reactions.caster;
  const found = as && wasHurt(a.msg, a.tok.id) ? foeInSight(ctx, a.tok, as) : null;
  const it = reactionSpellItem(a.sheet.items, 'rebuke');
  if (!found || !it) return expired();
  const plan = plannedSlot(a.sheet, 'rebuke', wanted);
  // Zweiter Zauberplatz im selben Zug (2024): ablehnen, bevor nach echten Würfeln gefragt wird.
  if (ctx.hand && plan.paid) markSlotTurn(ctx.uses, a.sheet, {});
  const { roll, save } = castSpell(
    {
      db: ctx.db,
      advId: ctx.advId,
      activeSceneId: a.tok.sceneId,
      viewer: ctx.viewer,
      combat: ctx.combat,
    },
    {
      targetIds: [found.foe.id],
      ability: 'dex',
      dc: spellDc(a.sheet),
      half: true,
      damage: rebukeDice(plan.level),
      damageType: 'fire',
      magic: true,
    },
    rng,
    ctx.hand,
  );
  const level = payReaction(ctx, a.sheet, 'rebuke', wanted);
  ctx.commitCombat(a.spent);
  store(ctx, {
    ...a.msg,
    reactions: { ...a.reactions, offers: withoutToken(a.reactions, a.tok.id) },
  });
  const hidden = a.msg.hidden || unseen(ctx.cond, a.sheet);
  ctx.post({
    kind: 'roll',
    text: it.name,
    roll,
    save,
    hidden,
    characterName: a.sheet.name,
    who: { speaker: a.tok.id },
    sceneId: a.tok.sceneId,
    about: [found.foe.id],
    target: null,
    reactions: spellReactions(
      { ...ctx, combat: a.spent },
      {
        // Die Figur, nicht der Bogen: Mehrere Monster können sich einen teilen.
        as: a.tok.id,
        level,
        hidden,
        paid: plan.paid,
        targets: [found.foe.id],
      },
    ),
  });
}
