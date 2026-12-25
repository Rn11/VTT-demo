import {
  COUNTER_RANGE_M,
  buffSaveTerm,
  byHand,
  combatantOfToken,
  consumeStagger,
  counterAuto,
  counterDc,
  isStaggered,
  nameUnknown,
  rollDice,
  saveExpression,
  signed,
  spellDc,
  spellcastingModifier,
  type Character,
  type Message,
  type MessageReactions,
  type ReactionOffer,
  type Rng,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { auraSaveTerm, dropAreas } from './areas';
import { attacker, playerSide } from './attack';
import { endConcentrationFor } from './concentration';
import { withEffects } from './effects';
import { ownsDice, throwDice, type Hand, type handSources } from './handDice';
import { linkedTokens } from './hplink';
import { canResist, spendResist } from './legendary';
import {
  expired,
  loadMessage,
  metersBetween,
  notice,
  offer,
  postRoll,
  reactor,
  reactorName,
  sheetOf,
  store,
  withoutToken,
  type Applied,
  type CastCtx,
  type ReactionCtx,
} from './reactionCore';
import { editionOf, getOne, toMessage, toScene, toToken } from './repo';
import { withSlotBack } from './slotTurn';
import { owns } from './standIn';
import { traitEdge } from './traits';
import { sceneTokens, visibilityContext, visibleEntity, type Viewer } from './visibility';

/** Gegenzauber (D&D 5e): Angebote nach einem Zauber, Probe (2014) oder Rettungswurf (2024), Folgen. */

/** Gegenzauber: Gegner des Wirkers in 18 m, die ihn sehen (Spieler: nach ihrer Sicht). */
export function counterOffers(
  ctx: ReactionCtx,
  as: string | null | undefined,
  hidden: boolean,
): ReactionOffer[] {
  if (!ctx.combat.active || !as || !ctx.activeSceneId) return [];
  const scene = getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId);
  if (!scene) return [];
  const caster = attacker(ctx, scene, as);
  if (!caster.tokens.length) return [];
  const tokens = sceneTokens(ctx.db, ctx.advId, scene);
  const vis = visibilityContext(ctx.activeSceneId, scene, () => tokens);
  const dist = metersBetween(scene);
  const own = new Set(caster.tokens.map((t) => t.id));
  const sheets = new Set<string>();
  const out: ReactionOffer[] = [];
  for (const t of tokens) {
    if (own.has(t.id) || playerSide(ctx, t) === caster.players) continue;
    const sheet = reactor(ctx, t, 'counterspell');
    if (!sheet || sheets.has(sheet.id) || (hidden && sheet.ownerPlayerId)) continue;
    if (Math.min(...caster.tokens.map((c) => dist(t, c))) > COUNTER_RANGE_M) continue;
    if (sheet.ownerPlayerId) {
      const viewer: Viewer = { role: 'player', playerId: sheet.ownerPlayerId, name: '' };
      if (!caster.tokens.some((c) => visibleEntity(viewer, 'token', c, vis))) continue;
    }
    sheets.add(sheet.id);
    out.push(offer(ctx, 'counterspell', t, sheet));
  }
  return out;
}

/** Reaktionen auf einen gewirkten Zauber; null = keine. `level`: verbrauchter Zauberplatz. */
export function spellReactions(
  ctx: ReactionCtx,
  m: {
    as: string | null | undefined;
    level: number | null;
    hidden: boolean;
    paid?: boolean | undefined;
    /** Ziele, denen er Schaden machen kann: Sie antworten vielleicht mit Höllischem Tadel. */
    targets?: readonly string[] | undefined;
  },
): MessageReactions | null {
  const { as, level } = m;
  const offers = level ? counterOffers(ctx, as, m.hidden) : [];
  const answers = m.targets?.some((id) => {
    const t = ctx.combat.active && getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    return !!t && reactor(ctx, t, 'rebuke') !== null;
  });
  if (!offers.length && !(as && answers)) return null;
  return {
    offers,
    ...(offers.length && level ? { level } : {}),
    ...(as ? { caster: as } : {}),
    ...(as && offers.length && m.paid ? { paid: true } : {}),
  };
}

export function counterTarget(
  msg: Message,
  r: MessageReactions,
): { kind: 'counter'; level: number } {
  // Zu spät, wenn schon jemand gegen den Zauber gerettet hat.
  if (
    r.countered ||
    r.saving ||
    !r.level ||
    msg.save?.targets.some((x) => x.outcome !== 'pending' && !x.spared)
  )
    return expired();
  return { kind: 'counter', level: r.level };
}

/** Wurf des Reagierenden: vom Server oder mit echten Würfeln. */
type Probe = Pick<ReturnType<typeof handSources>, 'first' | 'own'>;

export const counterRoll = (c: Character): string =>
  `1d20${signed(spellcastingModifier(c.values))}`;

/** 2014: Platz ≥ Grad gelingt sofort, sonst Probe gegen SG 10 + Grad. */
function counterCheck(
  ctx: CastCtx,
  a: Applied,
  slot: number,
  level: number,
  { first, own }: Probe,
): boolean {
  if (counterAuto(slot, level)) return true;
  const dc = counterDc(level);
  const fallen = rollDice(counterRoll(a.sheet), first);
  const roll = own ? byHand(fallen) : fallen;
  postRoll(ctx, a, `Gegenzauber (SG ${dc})`, null, roll);
  return roll.total >= dc;
}

/** Der Unterbrochene: Bogen und Figur zu `reactions.caster`. */
function interrupted(ctx: CastCtx, r: MessageReactions) {
  const as = r.caster ?? '';
  const caster = as ? sheetOf(ctx, as) : null;
  const token =
    getOne(ctx.db, 'tokens', toToken, as, ctx.advId) ??
    (caster &&
      linkedTokens(ctx.db, ctx.advId, caster.id).find((t) => t.sceneId === ctx.activeSceneId));
  return { caster, token: token ?? undefined, id: token?.id ?? as };
}

/** 2024: KO-Rettungswurf des Unterbrochenen gegen den Zauber-SG des Reagierenden. Gelang der Gegenzauber? */
function counterSave(
  ctx: CastCtx,
  msg: Message,
  r: MessageReactions,
  dc: number,
  rng: Rng,
  hand?: Hand,
): boolean {
  const { caster, token, id } = interrupted(ctx, r);
  const fighter = token ? combatantOfToken(ctx.combat, token) : undefined;
  // Gegenzauber ist Magie: Magieresistenz zählt.
  const edge = traitEdge(ctx, id, { kind: 'save', ability: 'con', magic: true });
  const mode = isStaggered(fighter) ? 'disadvantage' : 'normal';
  const expression =
    saveExpression(editionOf(ctx), caster, 'con', mode) +
    buffSaveTerm(token?.buffs, 'con') +
    auraSaveTerm(ctx, id);
  const rolled = edge.apply(withEffects(ctx, id, 'save', expression), expression);
  // Wirft `HandAsk`, solange die Augen fehlen: vorher ist nichts gebucht.
  const roll = edge.note(throwDice(hand, rolled, rng, caster?.name ?? token?.name));
  // Rettungsbonus von SL-Figuren bleibt geheim; das Ergebnis steht in der Meldung danach.
  const secret = !(caster ?? token)?.ownerPlayerId;
  const save: NewMessage = {
    kind: 'roll',
    text: `KO-Rettungswurf gegen Gegenzauber (SG ${dc})`,
    i18n: { key: 'logCounterSave', params: { dc: String(dc) } },
    roll,
    hidden: msg.hidden || secret,
    about: id,
    characterName: msg.characterName,
    who: { speaker: id },
    target: null,
  };
  ctx.post(save, secret);
  // Taumelhieb: Nachteil auf diesen einen Wurf.
  const spent = fighter ? consumeStagger(ctx.combat, new Set([fighter.id])) : ctx.combat;
  // Legendäre Resistenz der Monster springt wie bei anderen Rettungswürfen von selbst ein.
  const resist =
    roll.total < dc &&
    caster?.ownerPlayerId === null &&
    canResist({ ...ctx.econ, combat: spent }, id);
  const next = resist ? spendResist(spent, [resist.id]) : spent;
  if (next !== ctx.combat) ctx.commitCombat(next);
  return roll.total < dc && !resist;
}

/** Regelstand 2024: Der Platz des unterbrochenen Zaubers ist nicht verbraucht. */
function returnSlot(ctx: CastCtx, r: MessageReactions): void {
  const sheet = r.paid && r.level && r.caster ? sheetOf(ctx, r.caster) : null;
  if (!sheet) return;
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ?')
    .run(JSON.stringify(withSlotBack(ctx, sheet.values, r.level!)), sheet.id);
  ctx.uses.broadcastCharacter(sheet.id);
}

/** Wer unterbrach: Name fürs Protokoll, Figur, ob Spieler den Namen kennen. */
interface By {
  name: string;
  token: string;
  unknown: boolean;
}

/** Ausgang eintragen: Bei Erfolg endet der Zauber samt Konzentration und Flächen. */
function settleCounter(
  ctx: CastCtx,
  msg: Message,
  { saving: _s, ...reactions }: MessageReactions,
  by: By,
  ok: boolean,
): void {
  const { attack } = msg;
  const stopped = ok &&
    attack && {
      ...attack,
      targets: attack.targets.map((x) => ({ ...x, outcome: 'miss' as const })),
      damage: null,
      crit: false,
    };
  store(ctx, {
    ...msg,
    attack: stopped || (attack ?? null),
    reactions: {
      ...reactions,
      offers: ok ? [] : withoutToken(reactions, by.token).filter((o) => o.spell !== 'counterspell'),
      countered: { by: by.name, ok, ...(by.unknown ? { unknown: true } : {}) },
    },
  });
  if (ok) {
    endConcentrationFor(ctx.cond, msg.id);
    dropAreas(ctx.cond, msg.id);
    ctx.uncast(msg.id);
  }
  const { name } = by;
  const spell = msg.hidden ? '?' : msg.text || '?';
  const text = ok
    ? `${name} unterbricht „${spell}“ per Gegenzauber.`
    : `${name}: Gegenzauber gegen „${spell}“ misslingt.`;
  const key = ok ? 'logCounterOk' : 'logCounterFail';
  ctx.post(notice(text, key, { name, spell }, msg.hidden, by.token));
}

/** Wirft der Unterbrochene selbst? Dann wartet der Zauber auf ihn; liefert seinen Spieler. */
function throwsHimself(ctx: CastCtx, r: MessageReactions): string | null {
  const { caster, token } = interrupted(ctx, r);
  const owner = (caster ?? token)?.ownerPlayerId ?? null;
  return owner && ownsDice(ctx, owner) ? owner : null;
}

export function applyCounter(
  ctx: CastCtx,
  a: Applied,
  slot: number,
  level: number,
  probe: Probe | null,
  rng: Rng,
): void {
  ctx.commitCombat(a.spent);
  const { msg, reactions, tok } = a;
  const by = { name: reactorName(tok), token: tok.id, unknown: nameUnknown(tok) };
  if (probe)
    return settleCounter(ctx, msg, reactions, by, counterCheck(ctx, a, slot, level, probe));
  const now = { ...ctx, combat: a.spent };
  const dc = spellDc(a.sheet);
  const owner = throwsHimself(ctx, reactions);
  if (!owner) return finishSave(now, msg, reactions, by, dc, rng);
  const { name: who, ...rest } = by;
  store(ctx, {
    ...msg,
    reactions: { ...reactions, saving: { dc, owner, by: who, ...rest } },
  });
  const spell = msg.hidden ? '?' : msg.text || '?';
  const text = `${who} wirkt Gegenzauber gegen „${spell}“: Der KO-Rettungswurf steht aus.`;
  ctx.post(notice(text, 'logCounterWait', { name: who, spell }, msg.hidden, tok.id));
}

function finishSave(
  ctx: CastCtx,
  msg: Message,
  r: MessageReactions,
  by: By,
  dc: number,
  rng: Rng,
  hand?: Hand,
): void {
  const ok = counterSave(ctx, msg, r, dc, rng, hand);
  if (ok) returnSlot(ctx, r);
  settleCounter(ctx, msg, r, by, ok);
}

/** Ausstehender KO-Rettungswurf: sein Spieler (mit eigenen Würfeln) oder die Spielleitung. */
export function rollCounterSave(ctx: CastCtx, messageId: string, rng: Rng): void {
  const msg = loadMessage(ctx, messageId);
  const r = msg.reactions;
  if (!r?.saving) return expired();
  const { dc, owner, by = '?', token = '', unknown = false } = r.saving;
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, owner)) throw new ActionError('forbidden');
  finishSave(ctx, msg, r, { name: by, token, unknown }, dc, rng, ctx.hand);
}

/** Solange der Rettungswurf gegen den Gegenzauber aussteht, wirkt der Zauber noch nicht. */
export function requireSettled(msg: Pick<Message, 'reactions'>): void {
  if (msg.reactions?.countered?.ok) throw new ActionError('spellCountered');
  if (msg.reactions?.saving) throw new ActionError('counterPending');
}

export function requireSettledId(ctx: Pick<ReactionCtx, 'db' | 'advId'>, messageId: string): void {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId);
  if (row) requireSettled(toMessage(row as Record<string, unknown>));
}
