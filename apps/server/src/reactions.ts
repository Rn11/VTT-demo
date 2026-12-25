import {
  SHIELD_AC,
  adjacent,
  attackD20,
  attackOutcome,
  changesDamage,
  combatantOf,
  combineAdvantage,
  imposeDisadvantage,
  ownSupply,
  rulesOf,
  reactionSpellItem,
  shieldTurnsMiss,
  uncritExpression,
  useCost,
  type Advantage,
  type AttackResult,
  type ItemUse,
  type Message,
  type MessageReactions,
  type ReactionOffer,
  type Rng,
  type RollResult,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { attacker, playerSide, rerolledExtras, rollDamage } from './attack';
import { applyCounter, counterRoll, counterTarget, spellReactions } from './counterspell';
import { speakerCombatant, unsneaked } from './economy';
import { handSources } from './handDice';
import { mobMessages } from './mob';
import {
  expired,
  loadMessage,
  notice,
  offer,
  payReaction,
  reactor,
  reactorName,
  sees,
  sheetOf,
  spendReaction,
  store,
  storeAttack,
  withoutToken,
  type Applied,
  type CastCtx,
  type CastRequest,
  type ReactionCtx,
} from './reactionCore';
import { applyFeature, featureOffers, redirect, type Strike } from './reactionFeatures';
import { castRebuke, rebukeOffers } from './rebuke';
import { editionOf, getOne, toScene, toToken } from './repo';
import { fixedDamage } from './appliedDamage';
import { markSlotTurn } from './slotTurn';
import { owns } from './standIn';
import { sceneTokens } from './visibility';

/**
 * Reaktionen (D&D 5e) auf dem Server. Nach einem Treffer bzw. einem gewirkten Zauber bekommt die
 * Nachricht Angebote für passende Figuren (Zauber oder Merkmal im Bogen, Reaktion frei,
 * handlungsfähig, sieht den Auslöser). Spieler sehen nur ihre eigenen Angebote. Annehmen prüft alles
 * erneut und kostet die Reaktion samt Zauberplatz, Ki oder Inspiration. Gegenzauber: counterspell.ts,
 * Merkmale: reactionFeatures.ts, Höllischer Tadel: rebuke.ts.
 */

/** Schild: getroffene Ziele, bei denen +5 RK den Treffer abwenden würde. */
export function shieldOffers(
  ctx: ReactionCtx,
  attack: AttackResult,
  total: number,
  hidden: boolean,
): ReactionOffer[] {
  if (!ctx.combat.active) return [];
  const out: ReactionOffer[] = [];
  for (const x of attack.targets) {
    if (x.outcome !== 'hit' || x.ac === null || x.shield || !shieldTurnsMiss(total, x.ac)) continue;
    const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    const sheet = t && reactor(ctx, t, 'shield');
    // Verdeckter Wurf der SL: Spieler erfahren nichts davon.
    if (!t || !sheet || (hidden && sheet.ownerPlayerId)) continue;
    out.push(offer(ctx, 'shield', t, sheet));
  }
  return out;
}

/** Nachteil bringt nur etwas, wenn der Angriff noch keinen hat (auch keinen aufgehobenen). */
const alreadyWorse = ({ advantage }: AttackResult): boolean =>
  advantage?.mode === 'disadvantage' ||
  !!advantage?.sources.some((s) => s.effect === 'disadvantage');

/** Schutz: Verbündete mit Schild direkt neben dem getroffenen Ziel, die den Angreifer sehen. */
export function protectionOffers(
  ctx: ReactionCtx,
  attack: AttackResult,
  roll: RollResult,
  as: string | null | undefined,
  hidden: boolean,
): ReactionOffer[] {
  const [hit] = attack.targets;
  if (!ctx.combat.active || !as || !hit || attack.targets.length > 1) return [];
  const struck = hit.outcome === 'hit' || hit.outcome === 'crit';
  if (!struck || alreadyWorse(attack) || attackD20(roll) === null) return [];
  const target = getOne(ctx.db, 'tokens', toToken, hit.tokenId, ctx.advId);
  const scene = target && getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  if (!target || !scene) return [];
  const foe = attacker(ctx, scene, as);
  const side = playerSide(ctx, target);
  if (!foe.tokens.length || foe.players === side) return [];
  const tokens = sceneTokens(ctx.db, ctx.advId, scene);
  const foes = new Set(foe.tokens.map((t) => t.id));
  const sheets = new Set<string>();
  return tokens.flatMap((t) => {
    const beside = t.id !== target.id && !foes.has(t.id) && adjacent(t, target, scene.gridSize);
    if (!beside || playerSide(ctx, t) !== side) return [];
    const sheet = reactor(ctx, t, 'protection');
    if (!sheet || sheets.has(sheet.id) || sheet.id === target.characterId) return [];
    if ((hidden && sheet.ownerPlayerId) || !sees(ctx, scene, tokens, t, sheet, foe.tokens))
      return [];
    sheets.add(sheet.id);
    return [offer(ctx, 'protection', t, sheet)];
  });
}

/** Kostet dieser Eintrag gleich einen Zauberplatz (statt Ladungen oder gar nichts)? Vor dem Abbuchen fragen. */
export function costsSlot(
  ctx: Pick<ReactionCtx, 'db' | 'advId'>,
  as: string | null | undefined,
  use: ItemUse | undefined,
): boolean {
  if (!as || !use || use.spell !== undefined) return false;
  const sheet = sheetOf(ctx, as);
  const it = sheet?.items.find((x) => x.name === use.item);
  return !!sheet && !!it && useCost(sheet, it)?.kind === 'slot';
}

/** Alle Angebote zu einem Angriffswurf. */
export function attackOffers(
  ctx: ReactionCtx,
  s: Strike,
  as: string | null | undefined,
): ReactionOffer[] {
  if (!ctx.combat.active) return [];
  const hurt = s.attack.damage ? s.attack.targets.filter((x) => x.outcome !== 'miss') : [];
  return [
    ...shieldOffers(ctx, s.attack, s.roll.total, s.hidden),
    ...protectionOffers(ctx, s.attack, s.roll, as, s.hidden),
    ...featureOffers(ctx, s, as),
    ...rebukeOffers(
      ctx,
      hurt.map((x) => x.tokenId),
      as,
      s.hidden,
    ),
  ];
}

export interface Trigger {
  attack?: AttackResult | null;
  roll: RollResult | null;
  hidden: boolean;
  paid?: boolean;
  label?: string | undefined;
  /** Ziele eines Schadenszaubers mit Rettungswurf. */
  targets?: readonly string[] | undefined;
}

/** Angebote für eine neue Nachricht; null = keine. `level`: verbrauchter Zauberplatz. */
export function reactionsFor(
  ctx: ReactionCtx,
  { attack, roll, hidden, paid, label = '', targets }: Trigger,
  as: string | null | undefined,
  level: number | null,
): MessageReactions | null {
  const strike = attack && roll ? attackOffers(ctx, { attack, roll, hidden, label }, as) : [];
  const spell = spellReactions(ctx, { as, level, hidden, paid, targets });
  if (!strike.length) return spell;
  return { ...(as ? { caster: as } : {}), ...spell, offers: [...strike, ...(spell?.offers ?? [])] };
}

/** Reaktion aus einem Angebot ausführen: prüfen, würfeln, bezahlen, Nachricht neu bewerten. */
export function castReaction(ctx: CastCtx, req: CastRequest, rng: Rng): void {
  const msg = loadMessage(ctx, req.messageId);
  const r = msg.reactions;
  const o = r?.offers.find((x) => x.spell === req.spell && x.tokenId === req.tokenId);
  if (!r || !o) return expired();
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, o.owner)) throw new ActionError('forbidden');
  if (r.saving) throw new ActionError('counterPending');
  if (!ctx.combat.active || ctx.combat.round !== o.round) return expired();
  const tok = getOne(ctx.db, 'tokens', toToken, o.tokenId, ctx.advId) ?? expired();
  const sheet = reactor(ctx, tok, req.spell) ?? expired();
  const base = { msg, reactions: r, tok, sheet };
  if (req.spell === 'redirect') return redirect(ctx, { ...base, spent: ctx.combat }, req);
  const a: Applied = { ...base, spent: spendReaction(ctx, tok, sheet) };
  switch (req.spell) {
    case 'protection':
      return castProtection(ctx, a, rng);
    case 'rebuke':
      return castRebuke(ctx, a, req.slot, rng);
    case 'shield':
      return castShield(ctx, a, req.slot);
    case 'counterspell':
      return castCounter(ctx, a, req.slot, rng);
    default:
      return applyFeature(ctx, a, req.spell, rng);
  }
}

/**
 * Verzichten: Angebote dieser Figur fallen weg, die den Schaden noch ändern könnten. Eine Gruppe
 * greift auf einmal an, da gilt es für alle ihre Angriffe.
 */
export function passReaction(ctx: CastCtx, messageId: string, tokenId: string): void {
  const msg = loadMessage(ctx, messageId);
  const passed = (o: ReactionOffer) => o.tokenId === tokenId && changesDamage(o.spell);
  const mine = msg.reactions?.offers.find(passed) ?? expired();
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, mine.owner)) throw new ActionError('forbidden');
  const { mob } = msg.attack ?? {};
  for (const m of mob ? mobMessages(ctx, mob.id) : [msg]) {
    if (!m.reactions?.offers.some(passed)) continue;
    const offers = m.reactions.offers.filter((o) => !passed(o));
    store(ctx, { ...m, reactions: { ...m.reactions, offers } });
  }
}

function castProtection(ctx: CastCtx, a: Applied, rng: Rng): void {
  const next = protect(ctx, a.msg, a.tok, a.reactions, rng);
  // Zählt der Hinterhältige Angriff doch nicht, ist er in diesem Zug wieder frei.
  const { features, extras } = a.msg.attack ?? {};
  const lost = extras?.some((x) => x.feature === 'sneak') && next.sneakLost;
  const rogue = lost && features ? speakerCombatant(ctx.econ, features.as) : undefined;
  const combatants = a.spent.combatants.map((x) => (x.id === rogue?.id ? unsneaked(x) : x));
  ctx.commitCombat({ ...a.spent, combatants });
  next.apply();
}

function castShield(ctx: CastCtx, a: Applied, slot: number | undefined): void {
  const { ac } = shieldTarget(a.msg, a.tok.id);
  payReaction(ctx, a.sheet, 'shield', slot);
  applyShield(ctx, a, ac);
}

function castCounter(ctx: CastCtx, a: Applied, wanted: number | undefined, rng: Rng): void {
  const { sheet } = a;
  const { level } = counterTarget(a.msg, a.reactions);
  // Immer fragen, auch wenn der Platz reicht: Sonst verriete die Frage den Grad des Zaubers.
  // Regelstand 2024: Es würfelt der Unterbrochene, der Reagierende braucht keinen W20.
  const probes = rulesOf(editionOf(ctx)).counterspell === 'check';
  if (probes && ctx.hand && !ownSupply(sheet, reactionSpellItem(sheet.items, 'counterspell')!))
    markSlotTurn(ctx.uses, sheet, {});
  const probe = probes
    ? handSources(ctx.hand, [{ part: 'roll', expression: counterRoll(sheet) }], rng, sheet.name)
    : null;
  applyCounter(ctx, a, payReaction(ctx, sheet, 'counterspell', wanted), level, probe, rng);
}

function shieldTarget(msg: Message, tokenId: string): { kind: 'shield'; ac: number } {
  const x = msg.attack?.targets.find((t) => t.tokenId === tokenId);
  if (!x || x.outcome !== 'hit' || x.ac === null || x.shield) return expired();
  return { kind: 'shield', ac: x.ac };
}

/**
 * Gruppenangriff: Die Würfe fallen auf einmal, treffen aber der Reihe nach. Schild gilt darum auch
 * gegen alle späteren Angriffe derselben Gruppe, deren Schaden noch nicht angewendet ist.
 */
function shieldLater(ctx: CastCtx, first: Message, tok: Token): void {
  const mob = first.attack?.mob;
  if (!mob) return;
  const rows = mobMessages(ctx, mob.id);
  const later = rows.slice(rows.findIndex((m) => m.id === first.id) + 1);
  for (const m of later) {
    const { attack } = m;
    const x = attack?.targets.find((t) => t.tokenId === tok.id);
    if (!attack || !x || x.ac === null || x.shield || fixedDamage(ctx, m.id).length) continue;
    const miss = x.outcome === 'hit' && shieldTurnsMiss(m.roll?.total ?? 0, x.ac);
    const targets = attack.targets.map((t) =>
      t === x
        ? {
            ...x,
            ac: x.ac! + SHIELD_AC,
            shield: true,
            outcome: miss ? ('miss' as const) : x.outcome,
          }
        : t,
    );
    const hit = targets.some((t) => t.outcome !== 'miss');
    const offers = hit && m.reactions ? withoutToken(m.reactions, tok.id) : [];
    storeAttack(
      ctx,
      {
        ...m,
        attack: { ...attack, targets, damage: hit ? attack.damage : null },
        ...(m.reactions ? { reactions: { ...m.reactions, offers } } : {}),
      },
      attack,
    );
  }
}

/** Schild: +5 RK bis Zugbeginn; der Treffer wird neu bewertet. */
function applyShield(ctx: CastCtx, a: Applied, ac: number): void {
  const combatant = combatantOf(a.spent, a.tok)!;
  ctx.commitCombat({
    ...a.spent,
    combatants: a.spent.combatants.map((x) => (x.id === combatant.id ? { ...x, shield: true } : x)),
  });
  const attack = a.msg.attack!;
  const miss = shieldTurnsMiss(a.msg.roll?.total ?? 0, ac);
  const targets = attack.targets.map((x) =>
    x.tokenId === a.tok.id
      ? { ...x, ac: ac + SHIELD_AC, shield: true, outcome: miss ? ('miss' as const) : x.outcome }
      : x,
  );
  const hit = targets.some((x) => x.outcome !== 'miss');
  const offers = hit ? withoutToken(a.reactions, a.tok.id) : [];
  storeAttack(
    ctx,
    {
      ...a.msg,
      attack: { ...attack, targets, damage: hit ? attack.damage : null },
      reactions: { ...a.reactions, offers },
    },
    attack,
  );
  shieldLater(ctx, a.msg, a.tok);
  const name = reactorName(a.tok);
  ctx.post(
    miss
      ? notice(
          `${name} wirkt Schild: der Angriff verfehlt.`,
          'logShieldMiss',
          { name },
          a.msg.hidden,
          a.tok.id,
        )
      : notice(
          `${name} wirkt Schild: trifft trotzdem.`,
          'logShieldHit',
          { name },
          a.msg.hidden,
          a.tok.id,
        ),
  );
}

/**
 * Schutz: Nachteil auf den schon gewürfelten Angriff, dann neu bewerten. Prüft zuerst; das
 * Ergebnis speichert und meldet.
 */
function protect(
  ctx: CastCtx,
  msg: Message,
  tok: Token,
  reactions: MessageReactions,
  rng: Rng,
): { sneakLost: boolean; apply: () => void } {
  const { attack } = msg;
  const [hit] = attack?.targets ?? [];
  if (!attack || !msg.roll || !hit || hit.outcome === 'miss' || alreadyWorse(attack))
    return expired();
  // Schon angewendeter Schaden: erst zurücknehmen, sonst passt er nicht mehr zum Treffer.
  if (fixedDamage(ctx, msg.id).length) throw new ActionError('featureDamage');
  const roll = imposeDisadvantage(msg.roll, rng) ?? expired();
  const next = afterProtection(attack, msg.roll, roll, rng);
  const missed = next.targets[0]!.outcome === 'miss';
  const offers = withoutToken(reactions, tok.id).filter((o) => o.spell !== 'protection');
  const name = reactorName(tok);
  const apply = () => {
    ctx.db.prepare('UPDATE messages SET roll = ? WHERE id = ?').run(JSON.stringify(roll), msg.id);
    storeAttack(
      ctx,
      {
        ...msg,
        roll,
        attack: next,
        reactions: { ...reactions, offers: missed ? [] : offers },
      },
      attack,
    );
    const text = missed
      ? `${name} schützt mit dem Schild: der Angriff verfehlt.`
      : `${name} schützt mit dem Schild: trifft trotzdem.`;
    const key = missed ? 'logProtectMiss' : 'logProtectHit';
    ctx.post(notice(text, key, { name }, msg.hidden, tok.id));
  };
  return { sneakLost: missed || !next.features?.sneak, apply };
}

/** Ohne Vorteil braucht der Hinterhältige Angriff einen Gegner am Ziel, mit Nachteil geht er nie. */
function withoutSneak(attack: AttackResult, mode: Advantage): AttackResult {
  if (!attack.features?.sneak || (mode === 'normal' && attack.features.flanked)) return attack;
  const { sneak: _s, flanked: _f, ...features } = attack.features;
  const extras = attack.extras?.filter((x) => x.feature !== 'sneak');
  return { ...attack, features, ...(extras ? { extras } : {}) };
}

/** Angriff nach dem aufgezwungenen Nachteil gegen die schon ermittelte RK neu bewerten. */
function afterProtection(
  attack: AttackResult,
  before: RollResult,
  roll: RollResult,
  rng: Rng,
): AttackResult {
  const sources = [
    ...(attack.advantage?.sources ?? []),
    { reason: 'protection', effect: 'disadvantage' } as const,
  ];
  const mode = combineAdvantage(attack.advantage?.mode ?? 'normal', sources);
  const natOf = (r: RollResult) => {
    const die = attackD20(r);
    return die === 20 ? 20 : die === 1 ? 1 : null;
  };
  // Kritisch ohne natürliche 20: Ziel ist gelähmt oder bewusstlos, das bleibt so.
  const autoCrit = attack.crit && natOf(before) !== 20;
  const targets = attack.targets.map((x) => {
    const outcome = attackOutcome(roll.total, natOf(roll), x.ac);
    return { ...x, outcome: outcome === 'hit' && autoCrit ? ('crit' as const) : outcome };
  });
  const crit = targets.some((x) => x.outcome === 'crit');
  const base = { ...withoutSneak(attack, mode), targets, crit, advantage: { mode, sources } };
  if (targets.every((x) => x.outcome === 'miss')) {
    const { extras: _missed, ...rest } = base;
    return { ...rest, damage: null };
  }
  if (!attack.damage || crit === attack.crit) return base;
  const damage = rollDamage(uncritExpression(attack.damage.expression), false, rng);
  return { ...base, damage, ...rerolledExtras(base, false, rng) };
}
