import {
  COUNTER_RANGE_M,
  NO_REACTION,
  REACTION_LEVEL,
  cellsBetween,
  combatantOf,
  counterAuto,
  counterDc,
  buffSaveTerm,
  freeSlots,
  rulesOf,
  saveExpression,
  combatantOfToken,
  consumeStagger,
  isStaggered,
  spellDc,
  useCost,
  metersPerCell,
  reactionSpellItem,
  rollDice,
  shieldTurnsMiss,
  signed,
  slotKey,
  spellcastingModifier,
  SHIELD_AC,
  type AttackResult,
  type Character,
  type ItemUse,
  type Combat,
  type Message,
  type MessageReactions,
  type ReactionOffer,
  type ReactionSpell,
  type Advantage,
  adjacent,
  attackD20,
  byHand,
  attackOutcome,
  bestView,
  combineAdvantage,
  computeAc,
  hasStyle,
  imposeDisadvantage,
  raging,
  uncritExpression,
  type Scene,
  type SheetItem,
  type RollResult,
  type Rng,
  type Token,
  nameUnknown,
  withGraze,
} from '@vtt/shared';
import type { Db } from './db';
import { editionOf, getAdventure, getOne, toCharacter, toMessage, toScene, toToken } from './repo';
import { ActionError, type NewMessage } from './actions';
import { settleMarks } from './weaponMastery';
import { turnedMiss, undoHitEffect } from './hitEffect';
import { attacker, playerSide, rerolledExtras, rollDamage } from './attack';
import { appliedDamage } from './reroll';
import { mobMessages } from './mob';
import { spendFor, speakerCombatant, unsneaked, type EconomyCtx } from './economy';
import { spendForRoll, type UsesCtx } from './uses';
import { endConcentrationFor } from './concentration';
import { auraSaveTerm, dropAreas } from './areas';
import { withEffects } from './effects';
import { linkedTokens } from './hplink';
import { canResist, spendResist } from './legendary';
import type { ConditionCtx } from './conditions';
import { handSources, type Hand } from './handDice';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';
import { markSlotTurn, withSlotBack } from './slotTurn';
import { owns } from './standIn';
import { traitEdge } from './traits';

/**
 * Reaktionszauber (D&D 5e) auf dem Server. Nach einem Treffer bzw. einem gewirkten Zauber
 * bekommt die Nachricht Angebote für passende Figuren (eigener Zauber, freier Platz, Reaktion
 * frei, handlungsfähig; Gegenzauber: Gegner in 18 m, für Spieler sichtbar). Spieler sehen nur
 * ihre eigenen Angebote. Annehmen prüft alles erneut und kostet Reaktion + Zauberplatz.
 */

export interface ReactionCtx {
  db: Db;
  advId: string;
  activeSceneId: string | null;
  combat: Combat;
}

/** Nur in derselben Kampfrunde und im D&D-Bogen. */
const TEMPLATE = 'dnd5e';

/** Zauber samt Platz, bzw. Kampfstil „Schutz“ mit angelegtem Schild. */
function prepared(c: Character, spell: ReactionSpell): boolean {
  if (spell === 'protection')
    return !c.form && hasStyle(c, 'protection') && computeAc(c).shield !== null;
  const it = reactionSpellItem(c.items, spell);
  if (!it) return false;
  return innate(c, it)
    ? it.uses === null || it.uses > 0
    : freeSlots(c.values, REACTION_LEVEL[spell]).length > 0;
}

/** Monster mit eigenem Vorrat dafür („3/Tag“, „beliebig oft“): Zauberplätze zählen dann nie. */
const innate = (c: Character, it: SheetItem): boolean =>
  c.ownerPlayerId === null && (it.atWill === true || it.uses !== null);

/** Darf die Figur jetzt mit diesem Zauber reagieren? Liefert ihren Bogen. */
function reactor(ctx: ReactionCtx, t: Token, spell: ReactionSpell): Character | null {
  if (!t.characterId || t.hp === 0) return null;
  const sheet = getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  if (!sheet || sheet.templateId !== TEMPLATE) return null;
  if (!prepared(sheet, spell)) return null;
  // Im Kampfrausch zaubert niemand.
  if (spell !== 'protection' && raging(sheet)) return null;
  const c = combatantOf(ctx.combat, t);
  if (!c || c.reaction || c.surprised) return null;
  const conditions = [...t.conditions, ...sheet.conditions];
  return conditions.some((x) => NO_REACTION.includes(x)) ? null : sheet;
}

const offer = (ctx: ReactionCtx, spell: ReactionSpell, t: Token, sheet: Character) => ({
  spell,
  tokenId: t.id,
  name: t.name,
  owner: sheet.ownerPlayerId,
  round: ctx.combat.round,
});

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

/** Sieht die Figur den Angreifer? Spieler zusätzlich nur, was ihnen die Karte zeigt. */
function sees(
  ctx: ReactionCtx,
  scene: Scene,
  tokens: Token[],
  t: Token,
  sheet: Character,
  foes: readonly Token[],
): boolean {
  if (bestView(scene, tokens, [t], foes) === 'none') return false;
  if (!sheet.ownerPlayerId) return true;
  const viewer: Viewer = { role: 'player', playerId: sheet.ownerPlayerId, name: '' };
  const vis = visibilityContext(scene.id, scene, () => tokens);
  return foes.some((f) => visibleEntity(viewer, 'token', f, vis));
}

export const metersBetween =
  (scene: { gridSize: number } & Parameters<typeof metersPerCell>[0]) =>
  (a: Token, b: Token): number =>
    Math.round(cellsBetween(a, b, scene.gridSize) * metersPerCell(scene) * 10) / 10;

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

/** Bogen eines Sprechers (Bogen- oder Figuren-ID). */
function sheetOf(ctx: Pick<ReactionCtx, 'db' | 'advId'>, as: string): Character | null {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  return getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? null;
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

/** Angebote für eine neue Nachricht; null = keine. `level`: verbrauchter Zauberplatz. */
export function reactionsFor(
  ctx: ReactionCtx,
  m: { attack?: AttackResult | null; roll: RollResult | null; hidden: boolean; paid?: boolean },
  as: string | null | undefined,
  level: number | null,
): MessageReactions | null {
  const shield = m.attack && m.roll ? shieldOffers(ctx, m.attack, m.roll.total, m.hidden) : [];
  const counter = level ? counterOffers(ctx, as, m.hidden) : [];
  const guard = m.attack && m.roll ? protectionOffers(ctx, m.attack, m.roll, as, m.hidden) : [];
  const offers = [...shield, ...guard, ...counter];
  if (!offers.length) return null;
  if (!level) return { offers };
  return {
    offers,
    level,
    ...(as ? { caster: as } : {}),
    ...(as && m.paid ? { paid: true } : {}),
  };
}

export interface CastCtx extends ReactionCtx {
  /** Echte Würfel für die Probe des Gegenzaubers. */
  hand?: Hand | undefined;
  viewer: Viewer;
  econ: EconomyCtx;
  uses: UsesCtx;
  cond: ConditionCtx;
  commitCombat: (c: Combat) => void;
  /** `asGm`: Der Auslöser liest Verdecktes nicht mit. */
  post: (m: NewMessage, asGm?: boolean) => Message;
  broadcast: (m: Message) => void;
}

export interface CastRequest {
  messageId: string;
  tokenId: string;
  spell: ReactionSpell;
  slot?: number;
}

const expired = (): never => {
  throw new ActionError('reactionExpired');
};

function loadMessage(ctx: CastCtx, id: string): Message {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId);
  const msg = row ? toMessage(row as Record<string, unknown>) : null;
  if (!msg || !visibleMessage(ctx.viewer, msg))
    throw new ActionError('notFound', { what: 'message' });
  return msg;
}

/** Reaktionszauber aus einem Angebot wirken: prüfen, bezahlen, Nachricht neu bewerten. */
export function castReaction(ctx: CastCtx, req: CastRequest, rng: Rng): void {
  const msg = loadMessage(ctx, req.messageId);
  const r = msg.reactions;
  const o = r?.offers.find((x) => x.spell === req.spell && x.tokenId === req.tokenId);
  if (!r || !o) return expired();
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, o.owner)) throw new ActionError('forbidden');
  if (!ctx.combat.active || ctx.combat.round !== o.round) return expired();
  const tok = getOne(ctx.db, 'tokens', toToken, o.tokenId, ctx.advId) ?? expired();
  const sheet = reactor(ctx, tok, req.spell) ?? expired();
  const c = combatantOf(ctx.combat, tok)!;
  if (req.spell === 'protection') {
    const next = protect(ctx, msg, tok, r, rng);
    const free = spendFor(ctx.econ, c, 'reaction', sheet) ?? ctx.combat;
    // Zählt der Hinterhältige Angriff doch nicht, ist er in diesem Zug wieder frei.
    const { features, extras } = msg.attack ?? {};
    const lost = extras?.some((x) => x.feature === 'sneak') && next.sneakLost;
    const rogue = lost && features ? speakerCombatant(ctx.econ, features.as) : undefined;
    const combatants = free.combatants.map((x) => (x.id === rogue?.id ? unsneaked(x) : x));
    ctx.commitCombat({ ...free, combatants });
    return next.apply();
  }
  const check = req.spell === 'shield' ? shieldTarget(msg, tok.id) : counterTarget(msg, r);
  // Reaktion erst prüfen, dann Platz abbuchen, dann Kampfstand speichern.
  const spent = spendFor(ctx.econ, c, 'reaction', sheet) ?? ctx.combat;
  // Immer fragen, auch wenn der Platz reicht: Sonst verriete die Frage den Grad des Zaubers.
  // Regelstand 2024: Es würfelt der Unterbrochene, der Reagierende braucht keinen W20.
  const probes = check.kind === 'counter' && rulesOf(editionOf(ctx)).counterspell === 'check';
  if (probes && ctx.hand && !innate(sheet, reactionSpellItem(sheet.items, req.spell)!))
    markSlotTurn(ctx.uses, sheet, {});
  const probe = probes
    ? handSources(ctx.hand, [{ part: 'roll', expression: counterRoll(sheet) }], rng, sheet.name)
    : null;
  const slot = payReaction(ctx, sheet, req.spell, req.slot);
  const base = { msg, reactions: r, tok, sheet, spent };
  if (check.kind === 'shield') applyShield(ctx, base, check.ac);
  else applyCounter(ctx, base, slot, check.level, probe, rng);
}

/** Reaktionszauber bezahlen: Nutzung des Monsters („3/Tag“), sonst Zauberplatz. Gibt den Grad zurück. */
function payReaction(
  ctx: CastCtx,
  sheet: Character,
  spell: Exclude<ReactionSpell, 'protection'>,
  wanted?: number,
): number {
  const min = REACTION_LEVEL[spell];
  const it = reactionSpellItem(sheet.items, spell);
  if (!it || !innate(sheet, it)) return spendSlot(ctx, sheet, min, wanted);
  return spendForRoll(ctx.uses, sheet.id, { item: it.name }) ?? min;
}

/**
 * Zauberplatz ab Mindestgrad abbuchen (gewünschter Grad, sonst niedrigster freier). Unabhängig von
 * Grad/Nutzungen des Bogeneintrags, die der Spieler selbst setzen kann.
 */
function spendSlot(ctx: CastCtx, sheet: Character, min: number, wanted?: number): number {
  const free = freeSlots(sheet.values, min);
  const pick = free.find((x) => x.level === wanted) ?? free[0];
  if (!pick) throw new ActionError('noSpellSlot');
  const values = markSlotTurn(ctx.uses, sheet, {
    ...sheet.values,
    [slotKey(pick.level)]: pick.left - 1,
  });
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ? AND adventure_id = ?')
    .run(JSON.stringify(values), sheet.id, ctx.advId);
  ctx.uses.broadcastCharacter(sheet.id);
  return pick.level;
}

/** Name des Reagierenden; verdeckte Figur der SL bleibt für Spieler namenlos. */
const reactorName = (t: Token): string => (t.hidden ? '?' : t.name);

function shieldTarget(msg: Message, tokenId: string): { kind: 'shield'; ac: number } {
  const x = msg.attack?.targets.find((t) => t.tokenId === tokenId);
  if (!x || x.outcome !== 'hit' || x.ac === null || x.shield) return expired();
  return { kind: 'shield', ac: x.ac };
}

function counterTarget(msg: Message, r: MessageReactions): { kind: 'counter'; level: number } {
  // Zu spät, wenn schon jemand gegen den Zauber gerettet hat.
  if (
    r.countered ||
    !r.level ||
    msg.save?.targets.some((x) => x.outcome !== 'pending' && !x.spared)
  )
    return expired();
  return { kind: 'counter', level: r.level };
}

interface Applied {
  msg: Message;
  reactions: MessageReactions;
  tok: Token;
  sheet: Character;
  spent: Combat;
}

function store(ctx: CastCtx, msg: Message): void {
  ctx.db
    .prepare('UPDATE messages SET attack = ?, reactions = ? WHERE id = ? AND adventure_id = ?')
    .run(
      msg.attack ? JSON.stringify(msg.attack) : null,
      msg.reactions ? JSON.stringify(msg.reactions) : null,
      msg.id,
      ctx.advId,
    );
  ctx.broadcast(msg);
}

/** Ergebnis eines Angriffs geändert: Streifen und Marken ziehen nach. */
function storeAttack(ctx: CastCtx, msg: Message, before: AttackResult): void {
  const next = { ...msg, attack: msg.attack ? withGraze(msg.attack) : null };
  store(ctx, next);
  const combat = settleMarks(ctx.cond, next, before);
  if (combat) ctx.commitCombat(combat);
  const missed = turnedMiss(before, next.attack);
  const current = missed.length ? getAdventure(ctx.db, ctx.advId)?.combat : undefined;
  if (!current) return;
  const undone = undoHitEffect(ctx.cond, current, next.id, missed);
  if (undone !== current) ctx.commitCombat(undone);
}

const notice = (
  text: string,
  key: string,
  params: Record<string, string>,
  hidden: boolean,
  about: string,
) => ({
  kind: 'system' as const,
  text,
  i18n: { key, params },
  roll: null,
  hidden,
  about,
  who: { name: about },
  characterName: null,
  target: null,
});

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
    if (!attack || !x || x.ac === null || x.shield || appliedDamage(ctx, m.id).length) continue;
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
    const offers = (m.reactions?.offers ?? []).filter(
      (o) => !(o.tokenId === tok.id && o.spell === 'shield') && (hit || o.spell !== 'protection'),
    );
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
  const offers = a.reactions.offers.filter(
    (o) => !(o.spell === 'shield' && o.tokenId === a.tok.id),
  );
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
  if (appliedDamage(ctx, msg.id).length) throw new ActionError('featureDamage');
  const roll = imposeDisadvantage(msg.roll, rng) ?? expired();
  const next = afterProtection(attack, msg.roll, roll, rng);
  const missed = next.targets[0]!.outcome === 'miss';
  const offers = reactions.offers.filter((o) => o.spell !== 'protection');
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

/** Wurf des Reagierenden: vom Server oder mit echten Würfeln. */
type Probe = Pick<ReturnType<typeof handSources>, 'first' | 'own'>;

const counterRoll = (c: Character): string => `1d20${signed(spellcastingModifier(c.values))}`;

interface CounterTry {
  ok: boolean;
  /** Kampfstand danach (Reaktion, legendäre Resistenz). */
  combat: Combat;
}

/** 2014: Platz ≥ Grad gelingt sofort, sonst Probe gegen SG 10 + Grad. */
function counterCheck(
  ctx: CastCtx,
  a: Applied,
  slot: number,
  level: number,
  { first, own }: Probe,
): CounterTry {
  if (counterAuto(slot, level)) return { ok: true, combat: a.spent };
  const dc = counterDc(level);
  const fallen = rollDice(counterRoll(a.sheet), first);
  const roll = own ? byHand(fallen) : fallen;
  ctx.post({
    kind: 'roll',
    text: `Gegenzauber (SG ${dc})`,
    roll,
    hidden: a.msg.hidden,
    about: a.tok.id,
    characterName: a.sheet.name,
    who: { speaker: a.tok.id },
    target: null,
  });
  return { ok: roll.total >= dc, combat: a.spent };
}

/** 2024: KO-Rettungswurf des Unterbrochenen gegen den Zauber-SG des Reagierenden. */
function counterSave(ctx: CastCtx, a: Applied, rng: Rng): CounterTry {
  const as = a.reactions.caster ?? '';
  const caster = as ? sheetOf(ctx, as) : null;
  const token =
    getOne(ctx.db, 'tokens', toToken, as, ctx.advId) ??
    (caster &&
      linkedTokens(ctx.db, ctx.advId, caster.id).find((t) => t.sceneId === ctx.activeSceneId));
  const id = token?.id ?? as;
  const fighter = token ? combatantOfToken(a.spent, token) : undefined;
  // Taumelhieb: Nachteil auf diesen einen Wurf.
  const spent = fighter ? consumeStagger(a.spent, new Set([fighter.id])) : a.spent;
  const dc = spellDc(a.sheet);
  // Gegenzauber ist Magie: Magieresistenz zählt.
  const edge = traitEdge(ctx, id, { kind: 'save', ability: 'con', magic: true });
  const mode = isStaggered(fighter) ? 'disadvantage' : 'normal';
  const expression =
    saveExpression(editionOf(ctx), caster, 'con', mode) +
    buffSaveTerm(token?.buffs, 'con') +
    auraSaveTerm(ctx, id);
  const roll = edge.note(
    rollDice(edge.apply(withEffects(ctx, id, 'save', expression), expression), rng),
  );
  // Rettungsbonus von SL-Figuren bleibt geheim; das Ergebnis steht in der Meldung danach.
  const secret = !(caster ?? token)?.ownerPlayerId;
  const save: NewMessage = {
    kind: 'roll',
    text: `KO-Rettungswurf gegen Gegenzauber (SG ${dc})`,
    i18n: { key: 'logCounterSave', params: { dc: String(dc) } },
    roll,
    hidden: a.msg.hidden || secret,
    about: id,
    characterName: a.msg.characterName,
    who: { speaker: id },
    target: null,
  };
  ctx.post(save, secret);
  if (roll.total >= dc) return { ok: false, combat: spent };
  // Legendäre Resistenz der Monster springt wie bei anderen Rettungswürfen von selbst ein.
  const resist =
    caster && caster.ownerPlayerId === null && canResist({ ...ctx.econ, combat: spent }, id);
  return resist
    ? { ok: false, combat: spendResist(spent, [resist.id]) }
    : { ok: true, combat: spent };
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

function applyCounter(
  ctx: CastCtx,
  a: Applied,
  slot: number,
  level: number,
  probe: Probe | null,
  rng: Rng,
): void {
  const { ok, combat } = probe
    ? counterCheck(ctx, a, slot, level, probe)
    : counterSave(ctx, a, rng);
  ctx.commitCombat(combat);
  const name = reactorName(a.tok);
  const attack = a.msg.attack;
  store(ctx, {
    ...a.msg,
    attack:
      ok && attack
        ? {
            ...attack,
            targets: attack.targets.map((x) => ({ ...x, outcome: 'miss' as const })),
            damage: null,
            crit: false,
          }
        : (attack ?? null),
    reactions: {
      ...a.reactions,
      offers: [],
      countered: { by: name, ok, ...(nameUnknown(a.tok) ? { unknown: true } : {}) },
    },
  });
  if (ok) {
    if (!probe) returnSlot(ctx, a.reactions);
    endConcentrationFor(ctx.cond, a.msg.id);
    dropAreas(ctx.cond, a.msg.id);
  }
  const spell = a.msg.hidden ? '?' : a.msg.text || '?';
  ctx.post(
    ok
      ? notice(
          `${name} unterbricht „${spell}“ per Gegenzauber.`,
          'logCounterOk',
          { name, spell },
          a.msg.hidden,
          a.tok.id,
        )
      : notice(
          `${name}: Gegenzauber gegen „${spell}“ misslingt.`,
          'logCounterFail',
          { name, spell },
          a.msg.hidden,
          a.tok.id,
        ),
  );
}
