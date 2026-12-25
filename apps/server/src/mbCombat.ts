import {
  MB_FIELDS,
  adjacent,
  characterQuickRolls,
  isMb,
  mbArmorDie,
  mbArmorTier,
  mbBreakWeapon,
  mbGiftsWith,
  mbLoadPenalty,
  mbMendWeapon,
  mbStrikeGifts,
  mbTwoHanded,
  spendMbGift,
  mbAttackDr,
  mbCanSacrifice,
  mbDefenseDr,
  mbDouble,
  mbMaxDamage,
  mbNumber,
  mbOmenUses,
  mbShield,
  mbTest,
  mbVerdict,
  metersPerCell,
  rerollD20,
  rerollExpression,
  type HandPart,
  rollDice,
  type AttackResult,
  type AttackTarget,
  type Character,
  type ClientMessage,
  type ItemUse,
  type MbAttack,
  type Message,
  type RollResult,
  type Scene,
  type Token,
  byHand,
  type Rng,
  effectAc,
  opposedTerm,
  effectTerm,
} from '@vtt/shared';
import { effectsOf } from './effects';
import { handSources, throwDice } from './handDice';
import { ActionError, type NewMessage } from './actions';
import { HELPLESS, attacker, distance, targetCovers } from './attack';
import { nameFor } from './knowledge';
import { sheetOf } from './percent';
import type { DuelCtx } from './percentCombat';
import { writeSheet } from './mbGifts';
import { getOne, toMessage, toScene, toToken, editionOf } from './repo';
import { appliedDamage, fixedDamage } from './appliedDamage';
import { expireOffers } from './reroll';
import { writeValues } from './sdDying';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';
import { owns } from './standIn';

/**
 * Kampf in Mörk Borg (Regeln: shared/mb-attack.ts). Spieler greifen an und würfeln sofort; ein
 * Angriff der SL auf einen Spielercharakter wird angesagt, der Spieler wehrt ihn ab. Alle Werte
 * liest der Server aus den Bögen. Schaden wendet die SL an; bis dahin wirken Schild und Omen.
 */

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;
type Row = Record<string, unknown>;

const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };

interface Weapon {
  melee: boolean;
  expression: string;
  damage: string;
  use?: ItemUse;
}

function weaponOf(c: Character, label: string): Weapon | null {
  const rolls = characterQuickRolls(c);
  const i = rolls.findIndex((q) => q.mb && q.label === label);
  const q = rolls[i];
  const damage = rolls[i + 1];
  if (!q?.mb || !damage?.label.endsWith('⚔')) return null;
  return {
    melee: q.mb.melee,
    expression: q.expression,
    damage: damage.expression,
    ...(q.use ? { use: q.use } : {}),
  };
}

const mbSheet = (ctx: DuelCtx, id: string | undefined): Character | null => {
  const c = id ? sheetOf(ctx.db, ctx.advId, id) : null;
  return c && isMb(c) ? c : null;
};

/** Nahkampf nur daneben (Spieler), völlige Deckung schützt. */
function requireReach(
  ctx: DuelCtx,
  scene: Scene | null,
  from: Token[],
  target: Token,
  melee: boolean,
  cover: Msg<'mb.attack'>['cover'],
): void {
  if (!scene || !from.length) return;
  const name = nameFor(ctx.viewer, target);
  if (melee) {
    if (ctx.viewer.role === 'gm' || from.some((t) => adjacent(t, target, scene.gridSize))) return;
    const dist = distance(scene, from, target);
    throw new ActionError('outOfReach', { name, dist, reach: metersPerCell(scene) });
  }
  if (targetCovers(scene, from, [target], cover ?? 'auto').get(target.id) === 'total')
    throw new ActionError('totalCover', { name });
}

type Source = NonNullable<MbAttack['source']>;

const plus = (roll: RollResult, n: number): RollResult =>
  n ? { ...roll, total: roll.total + n } : roll;

/** Patzer eines Spielercharakters: Die Waffe zerbricht; hebt ein Omen ihn auf, ist sie wieder ganz. */
function wearWeapon(ctx: DuelCtx, mb: MbAttack, source: Source, hidden: boolean): MbAttack {
  // Der Bogen verriete dem Spieler den verdeckten Wurf der SL.
  if (hidden) return mb;
  const breaks = mb.side === 'attack' && !!mb.fumble && !mb.gmAttacker;
  const c = breaks === !!source.broke ? null : mbSheet(ctx, mb.attacker);
  if (!c) return mb;
  const { broke, ...whole } = source;
  if (broke) {
    const mended = mbMendWeapon(c, source.label, broke);
    if (mended) writeSheet(ctx, c, mended);
    return { ...mb, source: whole };
  }
  const broken = mbBreakWeapon(c, source.label);
  if (!broken) return mb;
  const { broke: lost, ...next } = broken;
  writeSheet(ctx, c, next);
  return { ...mb, source: { ...whole, broke: lost } };
}

/** Wer mit einem weggesteckten Zweihänder zuschlägt, hat ihn danach in den Händen. */
function drawWeapon(ctx: DuelCtx, id: string, label: string): void {
  const c = mbSheet(ctx, id);
  const at = c?.items.findIndex(
    (it) => it.name === label && it.equipped === false && mbTwoHanded(c, it),
  );
  if (!c || at === undefined || at < 0) return;
  const items = c.items.map((it, i) => (i === at ? { ...it, equipped: true } : it));
  writeSheet(ctx, c, { items });
}

/**
 * Ergebnis aus Wurf und eingesetzten Omen. `prev` = bisheriger Stand: Schaden und Rüstungswurf
 * bleiben liegen, solange der Angriff weiter trifft. `worn`: Die Rüstung leidet erst, wenn die SL
 * den Schaden anwendet (mbDamage.ts).
 */
function settle(
  ctx: DuelCtx,
  mb: MbAttack,
  source: Source,
  roll: RollResult,
  target: AttackTarget,
  prev?: AttackResult,
  damageRng: Rng = ctx.rng,
): Pick<AttackResult, 'targets' | 'damage' | 'crit' | 'mb'> {
  const { doubled: _d, armor: _a, shield: _s, crit: _c, fumble: _f, worn: _w, ...kept } = mb;
  const v = mbVerdict(mb, roll);
  const sheet = mbSheet(ctx, mb.defender);
  const tier = sheet ? mbArmorTier(sheet) : 0;
  const wears = v.hit && v.doubled && tier > 0;
  const flags = {
    ...(v.crit ? { crit: true as const } : {}),
    ...(v.fumble ? { fumble: true as const } : {}),
    ...(wears ? { worn: true as const } : {}),
  };
  const { armor: _old, ...plain } = target;
  if (!v.hit) {
    // Eingesetzte Gaben bleiben: Trifft ein neuer Wurf doch, wirken sie wieder.
    const { less: _l, maxed: _m, ...missed } = kept;
    return {
      targets: [{ ...plain, outcome: 'miss' }],
      damage: null,
      crit: false,
      mb: { ...missed, ...flags },
    };
  }
  // Ohne Zusatzschaden und Verdopplung, beides kommt unten neu dazu.
  const dealt = prev?.damage && plus(prev.damage, -(prev.mb?.extra ?? 0));
  const old = dealt ? (mb.doubled ? mbDouble(dealt, false) : dealt) : null;
  const rolled = old ?? rollDice(source.damage, damageRng);
  const total = mb.maxed ? mbMaxDamage(source.damage) : Math.max(0, rolled.total);
  const base = { ...rolled, total };
  const die = mbArmorDie(tier);
  const armor = mb.armor ?? (die ? { die, value: ctx.rng(die) } : undefined);
  const shield = mb.shield ?? (sheet && mbShield(sheet) ? (true as const) : undefined);
  const damage = plus(v.doubled ? mbDouble(base, true) : base, mb.extra ?? 0);
  const caught = (armor?.value ?? 0) + (shield ? 1 : 0) + (mb.less ?? 0);
  const soak = mb.thick ? Math.max(caught, damage.total - 1) : caught;
  return {
    targets: [{ ...plain, outcome: v.doubled ? 'crit' : 'hit', ...(soak ? { armor: soak } : {}) }],
    damage,
    crit: v.doubled,
    mb: {
      ...kept,
      ...flags,
      ...(v.doubled ? { doubled: true } : {}),
      ...(armor ? { armor } : {}),
      ...(shield ? { shield } : {}),
    },
  };
}

interface Scenery {
  target: Token;
  sceneId: string | null;
  secret: boolean;
}

/** Eintrag im Protokoll; `about` entscheidet, wer der Szene folgt. */
function post(
  ctx: DuelCtx,
  who: { id: string; name: string | null; hidden: boolean },
  label: string,
  at: Scenery,
  attack: AttackResult,
  roll: RollResult | null,
  attackerId: string,
): Message {
  const m: NewMessage = {
    kind: roll ? 'roll' : 'chat',
    text: label,
    roll,
    target: null,
    hidden: who.hidden,
    characterName: who.name,
    who: { speaker: who.id },
    sceneId: at.sceneId,
    about: [at.target.id, attackerId],
    attack,
  };
  return ctx.post(m);
}

const entry = ({ target, secret }: Scenery): AttackTarget => ({
  tokenId: target.id,
  name: target.name,
  ac: null,
  outcome: 'miss',
  ...(secret ? { secret: true } : {}),
});

const helpless = (t: Token): boolean => t.conditions.some((c) => HELPLESS.includes(c));

function loadScene(ctx: DuelCtx, id: string | null): Scene | null {
  return id ? getOne(ctx.db, 'scenes', toScene, id, ctx.advId) : null;
}

/** Angriff: Spieler würfeln sofort, Angriffe der SL auf Spielercharaktere warten auf die Abwehr. */
export function mbAttack(ctx: DuelCtx, msg: Msg<'mb.attack'>): void {
  const name = ctx.speaker(msg.as);
  const sheet = mbSheet(ctx, msg.as);
  const weapon = sheet && weaponOf(sheet, msg.label);
  if (!sheet || !weapon) throw new ActionError('percentNoAttack');
  const scene = loadScene(ctx, ctx.activeSceneId);
  const vis = visibilityContext(scene?.id ?? null, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const target = getOne(ctx.db, 'tokens', toToken, msg.targetId, ctx.advId);
  if (!target || !visibleEntity(ctx.viewer, 'token', target, vis))
    throw new ActionError('notFound', { what: 'token' });
  const from = attacker(ctx, scene, msg.as).tokens;
  requireReach(ctx, scene, from, target, weapon.melee, msg.cover);
  const defender = mbSheet(ctx, target.id);
  const defends = !sheet.ownerPlayerId && !!defender?.ownerPlayerId;
  const owner = target.ownerPlayerId ?? defender?.ownerPlayerId;
  const fx = effectsOf(ctx, msg.as);
  const attackExpr = weapon.expression + effectTerm(fx, 'attack');
  const source: Source = {
    as: msg.as,
    label: msg.label,
    damage: weapon.damage + effectTerm(fx, 'damage'),
  };
  const mb: MbAttack = {
    side: defends ? 'defense' : 'attack',
    dr: defends
      ? mbDefenseDr(sheet, defender) + mbLoadPenalty(defender)
      : mbAttackDr(defender) +
        (weapon.melee ? mbLoadPenalty(sheet) : 0) +
        effectAc(effectsOf(ctx, target.id)),
    attacker: sheet.id,
    ...(defender ? { defender: defender.id } : {}),
    ...(sheet.ownerPlayerId ? {} : { gmAttacker: true as const }),
    ...(owner ? { owner } : { gmDefender: true as const }),
    ...(helpless(target) ? { helpless: true as const } : {}),
    source,
  };
  const at: Scenery = {
    target,
    sceneId: scene?.id ?? null,
    secret: !visibleEntity(ANY_PLAYER, 'token', target, vis),
  };
  const kind = weapon.melee ? 'melee' : 'ranged';
  const who = { id: msg.as, name, hidden: Boolean(msg.hidden) };
  const open = defends && !mb.helpless;
  if (ctx.hand) ctx.payable(msg.as, 'attack', weapon.use);
  // Fragt nach den Augen, bevor Aktion und Munition verbraucht sind.
  const dice = open
    ? null
    : handSources(
        ctx.hand,
        [
          { part: 'roll', expression: attackExpr },
          { part: 'damage', expression: source.damage },
        ],
        ctx.rng,
      );
  ctx.pay(msg.as, 'attack', weapon.use);
  ctx.reveal(msg.as);
  if (!who.hidden) drawWeapon(ctx, sheet.id, msg.label);
  if (!dice) {
    const attack: AttackResult = {
      targets: [entry(at)],
      damage: null,
      crit: false,
      kind,
      mb: { ...mb, open: true },
    };
    post(ctx, who, msg.label, at, attack, null, msg.as);
    return;
  }
  const thrown = rollDice(attackExpr, dice.first);
  const roll = dice.own ? byHand(thrown) : thrown;
  const result = settle(ctx, mb, source, roll, entry(at), undefined, dice.damage);
  const attack: AttackResult = {
    ...result,
    kind,
    mb: wearWeapon(ctx, result.mb!, source, who.hidden),
  };
  const sent = post(ctx, who, msg.label, at, attack, roll, msg.as);
  // Ein neuer Wurf: Ältere Angebote (Probe, Kraft) verfallen.
  expireOffers(ctx, ctx.advId, sheet.id, sent.id);
}

interface Loaded {
  m: Message;
  attack: AttackResult;
  mb: MbAttack;
  source: Source;
  target: AttackTarget;
}

function load(ctx: DuelCtx, messageId: string): Loaded {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId) as Row | undefined;
  const m = row && toMessage(row);
  if (!m || !visibleMessage(ctx.viewer, m)) throw new ActionError('notFound', { what: 'message' });
  const { attack } = m;
  const [target] = attack?.targets ?? [];
  if (!attack?.mb?.source || !target) throw new ActionError('reactionExpired');
  return { m, attack, mb: attack.mb, source: attack.mb.source, target };
}

/** Darf der Betrachter für diesen Bogen entscheiden? */
function requireOwn(ctx: DuelCtx, c: Character | null): Character {
  if (!c) throw new ActionError('notFound', { what: 'character' });
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId))
    throw new ActionError('forbidden');
  return c;
}

function save(ctx: DuelCtx, m: Message, attack: AttackResult, roll: RollResult | null): void {
  ctx.db
    .prepare('UPDATE messages SET attack = ?, roll = ? WHERE id = ?')
    .run(JSON.stringify(attack), roll ? JSON.stringify(roll) : null, m.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...m, attack, roll });
}

/** Abwehrwurf gegen einen angesagten Angriff. */
export function mbDefend(ctx: DuelCtx, msg: Msg<'mb.defend'>): void {
  const { m, attack, mb, source, target } = load(ctx, msg.messageId);
  if (!mb.open) throw new ActionError('reactionExpired');
  const token = getOne(ctx.db, 'tokens', toToken, target.tokenId, ctx.advId);
  if (!token) throw new ActionError('reactionExpired');
  const me = requireOwn(ctx, mbSheet(ctx, mb.defender));
  const ac = effectAc(effectsOf(ctx, token.id));
  // Im Angriff der Gegner würfelt nur der Spieler: Ihr Bonus geht von seiner Abwehr ab.
  const foe = opposedTerm(effectTerm(effectsOf(ctx, source.as), 'attack'));
  const guard = (ac ? `${ac > 0 ? '+' : ''}${ac}` : '') + foe;
  const { open: _open, ...closed } = mb;
  // Rüstung und Zustand können sich seit der Ansage geändert haben.
  const now: MbAttack = {
    ...closed,
    dr: mbDefenseDr(mbSheet(ctx, mb.attacker), me) + mbLoadPenalty(me),
    ...(helpless(token) ? { helpless: true } : {}),
  };
  const roll = throwDice(ctx.hand, mbTest(me, 'agility') + guard, ctx.rng, me.name);
  const result = settle(ctx, now, source, roll, target);
  // Ansage schließen: Ein zweiter Klick findet nichts Offenes mehr.
  save(ctx, m, { ...attack, mb: { ...closed, open: false } }, null);
  const sent = post(
    ctx,
    { id: me.id, name: me.name, hidden: m.hidden },
    m.text,
    { target: token, sceneId: token.sceneId, secret: target.secret === true },
    { ...result, ...(attack.kind ? { kind: attack.kind } : {}) },
    roll,
    source.as,
  );
  expireOffers(ctx, ctx.advId, me.id, sent.id);
}

/**
 * Schon angewendeter Schaden: erst zurücknehmen. Von selbst gebuchter zieht nach (booking.ts), aber
 * nur am letzten Angriff dieses Bogens, sonst ginge es beliebig weit zurück.
 */
function requirePending(ctx: DuelCtx, m: Message, sheetId: string): void {
  if (fixedDamage(ctx, m.id).length) throw new ActionError('rerollDamage');
  if (appliedDamage(ctx, m.id).length && !isLatest(ctx, m.id, sheetId))
    throw new ActionError('reactionExpired');
}

export function mbSacrifice(ctx: DuelCtx, msg: Msg<'mb.shield'>): void {
  const { m, attack, mb } = load(ctx, msg.messageId);
  const me = requireOwn(ctx, mbSheet(ctx, mb.defender));
  requirePending(ctx, m, me.id);
  if (!mbCanSacrifice(m) || !mbShield(me)) throw new ActionError('reactionExpired');
  writeValues(ctx, me.id, { [MB_FIELDS.shield]: false });
  const targets = attack.targets.map(({ armor: _a, ...x }): AttackTarget => x);
  save(
    ctx,
    m,
    { ...attack, targets, damage: null, mb: { ...mb, sacrificed: true } },
    m.roll ?? null,
  );
  dropShield(ctx, me.id, m.id);
}

/** Der Schild ist hin: Er mindert auch andere Treffer nicht mehr, deren Schaden noch aussteht. */
function dropShield(ctx: DuelCtx, defender: string, except: string): void {
  const rows = ctx.db
    .prepare(
      `SELECT * FROM messages WHERE adventure_id = ? AND id <> ? AND attack LIKE '%"shield":true%'`,
    )
    .all(ctx.advId, except) as Row[];
  for (const m of rows.map(toMessage)) {
    const { attack } = m;
    if (attack?.mb?.defender !== defender || attack.mb.applied || attack.mb.sacrificed) continue;
    // „Nur 1 Schaden“ gilt auch ohne Schild.
    if (attack.mb.thick || appliedDamage(ctx, m.id).length) continue;
    const { shield: _s, ...mb } = attack.mb;
    const targets = attack.targets.map(({ armor = 0, ...x }): AttackTarget => ({
      ...x,
      ...(armor > 1 ? { armor: armor - 1 } : {}),
    }));
    save(ctx, m, { ...attack, targets, mb }, m.roll ?? null);
  }
}

/** Nur der letzte Angriff, an dem der Bogen beteiligt war, lässt sich noch ändern. */
function isLatest(ctx: DuelCtx, messageId: string, characterId: string): boolean {
  const rows = ctx.db
    .prepare(
      `SELECT attack FROM messages WHERE adventure_id = ? AND attack LIKE '%"mb":%'
       AND rowid > (SELECT rowid FROM messages WHERE id = ?)`,
    )
    .all(ctx.advId, messageId) as { attack: string }[];
  return !rows.some(({ attack }) => {
    const mb = (JSON.parse(attack) as AttackResult).mb;
    return mb && !mb.open && (mb.attacker === characterId || mb.defender === characterId);
  });
}

const LESS_DIE = 6;

export function mbOmen(ctx: DuelCtx, msg: Msg<'mb.omen'>): void {
  const { m, attack, mb, source, target } = load(ctx, msg.messageId);
  const me = requireOwn(ctx, mbSheet(ctx, msg.characterId));
  requirePending(ctx, m, me.id);
  if (mbNumber(me, MB_FIELDS.omens) <= 0) throw new ActionError('luckNone');
  if (!m.roll || !mbOmenUses(me, m).includes(msg.use) || !isLatest(ctx, m.id, me.id))
    throw new ActionError('mbOmenGone');
  const edition = editionOf(ctx);
  const dice = msg.use === 'reroll' ? rerollExpression(edition, m.roll, 'omens') : null;
  const parts: HandPart[] = dice
    ? [
        { part: 'roll', expression: dice },
        // Trifft erst der neue Wurf, wird Schaden fällig: gleich mitfragen, sonst verriete es den Treffer.
        ...(mb.side === 'attack' && !attack.damage
          ? [{ part: 'damage' as const, expression: source.damage }]
          : []),
      ]
    : [];
  const thrown = handSources(ctx.hand, parts, ctx.rng, me.name);
  const roll =
    msg.use === 'reroll' ? rerollD20(edition, m.roll, 'omens', thrown.first, thrown.own) : m.roll;
  if (!roll) throw new ActionError('mbOmenGone');
  const { calmed: _c, ...fresh } = mb;
  const next: Record<typeof msg.use, () => MbAttack> = {
    max: () => ({ ...mb, maxed: true }),
    less: () => ({ ...mb, less: (mb.less ?? 0) + ctx.rng(LESS_DIE) }),
    calm: () => ({ ...mb, calmed: true }),
    ease: () => ({ ...mb, eased: true }),
    // Ein neuer Wurf kann wieder ein Krit oder Patzer sein.
    reroll: () => fresh,
  };
  const result = settle(ctx, next[msg.use](), source, roll, target, attack, thrown.damage);
  writeValues(ctx, me.id, { [MB_FIELDS.omens]: mbNumber(me, MB_FIELDS.omens) - 1 });
  save(ctx, m, { ...attack, ...result, mb: wearWeapon(ctx, result.mb!, source, m.hidden) }, roll);
}

/** Gabe am Treffer: Zusatzschaden des Angreifers oder „nur 1 Schaden“ des Getroffenen. */
export function mbStrike(ctx: DuelCtx, msg: Msg<'mb.strike'>): void {
  const { m, attack, mb, source, target } = load(ctx, msg.messageId);
  const me = requireOwn(ctx, mbSheet(ctx, msg.characterId));
  requirePending(ctx, m, me.id);
  const it = mbStrikeGifts(me, m).find((x) => x.name === msg.item);
  if (!m.roll || !it) throw new ActionError('mbGiftGone');
  const boost = mbGiftsWith(me, 'boost').includes(it);
  const extra = boost ? Math.max(1, rollDice(it.roll, ctx.rng).total) : 0;
  const next: MbAttack = boost ? { ...mb, extra } : { ...mb, thick: true };
  const result = settle(ctx, next, source, m.roll, target, attack);
  writeSheet(ctx, me, { items: spendMbGift(me.items, it.name) });
  save(ctx, m, { ...attack, ...result }, m.roll);
}
