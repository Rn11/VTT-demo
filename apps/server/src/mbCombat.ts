import {
  MB_FIELDS,
  adjacent,
  characterQuickRolls,
  isMb,
  mbArmorDie,
  mbArmorTier,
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
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { HELPLESS, attacker, distance, targetCovers } from './attack';
import { nameFor } from './knowledge';
import { sheetOf } from './percent';
import type { DuelCtx } from './percentCombat';
import { getOne, toMessage, toScene, toToken } from './repo';
import { appliedDamage } from './reroll';
import { writeValues } from './sdDying';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';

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

/** Rüstungsstufe des Getroffenen ändern (Krit bzw. zurückgenommener Krit). */
function wearArmor(ctx: DuelCtx, sheet: Character, by: number): void {
  writeValues(ctx, sheet.id, { [MB_FIELDS.tier]: mbArmorTier(sheet) + by });
}

/**
 * Ergebnis aus Wurf und eingesetzten Omen. `prev` = bisheriger Stand: Schaden und Rüstungswurf
 * bleiben liegen, solange der Angriff weiter trifft.
 */
function settle(
  ctx: DuelCtx,
  mb: MbAttack,
  source: Source,
  roll: RollResult,
  target: AttackTarget,
  prev?: AttackResult,
): Pick<AttackResult, 'targets' | 'damage' | 'crit' | 'mb'> {
  const { doubled: _d, armor: _a, shield: _s, crit: _c, fumble: _f, worn, ...kept } = mb;
  const v = mbVerdict(mb, roll);
  const sheet = mbSheet(ctx, mb.defender);
  const tier = sheet ? mbArmorTier(sheet) : 0;
  const wears = v.hit && v.doubled && (worn === true || tier > 0);
  if (sheet && wears !== (worn === true)) wearArmor(ctx, sheet, wears ? -1 : 1);
  const flags = {
    ...(v.crit ? { crit: true as const } : {}),
    ...(v.fumble ? { fumble: true as const } : {}),
    ...(wears ? { worn: true as const } : {}),
  };
  const { armor: _old, ...plain } = target;
  if (!v.hit) {
    const { less: _l, maxed: _m, ...missed } = kept;
    return {
      targets: [{ ...plain, outcome: 'miss' }],
      damage: null,
      crit: false,
      mb: { ...missed, ...flags },
    };
  }
  const old = prev?.damage ? (mb.doubled ? mbDouble(prev.damage, false) : prev.damage) : null;
  const rolled = old ?? rollDice(source.damage, ctx.rng);
  const total = mb.maxed ? mbMaxDamage(source.damage) : Math.max(0, rolled.total);
  const base = { ...rolled, total };
  const die = mbArmorDie(tier);
  const armor = mb.armor ?? (die ? { die, value: ctx.rng(die) } : undefined);
  const shield = mb.shield ?? (sheet && mbShield(sheet) ? (true as const) : undefined);
  const soak = (armor?.value ?? 0) + (shield ? 1 : 0) + (mb.less ?? 0);
  return {
    targets: [{ ...plain, outcome: v.doubled ? 'crit' : 'hit', ...(soak ? { armor: soak } : {}) }],
    damage: v.doubled ? mbDouble(base, true) : base,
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
): void {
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
  ctx.post(m);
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
  const source: Source = { as: msg.as, label: msg.label, damage: weapon.damage };
  const mb: MbAttack = {
    side: defends ? 'defense' : 'attack',
    dr: defends ? mbDefenseDr(sheet, defender) : mbAttackDr(defender),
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
  ctx.pay(msg.as, 'attack', weapon.use);
  ctx.reveal(msg.as);
  if (defends && !mb.helpless) {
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
  const roll = rollDice(weapon.expression, ctx.rng);
  const attack: AttackResult = { ...settle(ctx, mb, source, roll, entry(at)), kind };
  post(ctx, who, msg.label, at, attack, roll, msg.as);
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
  if (ctx.viewer.role !== 'gm' && c.ownerPlayerId !== ctx.viewer.playerId)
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
  const { open: _open, ...closed } = mb;
  // Rüstung und Zustand können sich seit der Ansage geändert haben.
  const now: MbAttack = {
    ...closed,
    dr: mbDefenseDr(mbSheet(ctx, mb.attacker), me),
    ...(helpless(token) ? { helpless: true } : {}),
  };
  const roll = rollDice(mbTest(me, 'agility'), ctx.rng);
  const result = settle(ctx, now, source, roll, target);
  // Ansage schließen: Ein zweiter Klick findet nichts Offenes mehr.
  save(ctx, m, { ...attack, mb: closed }, null);
  post(
    ctx,
    { id: me.id, name: me.name, hidden: m.hidden },
    m.text,
    { target: token, sceneId: token.sceneId, secret: target.secret === true },
    { ...result, ...(attack.kind ? { kind: attack.kind } : {}) },
    roll,
    source.as,
  );
}

/** Schon angewendeter Schaden: erst zurücknehmen. */
function requirePending(ctx: DuelCtx, m: Message): void {
  if (appliedDamage(ctx, m.id).length) throw new ActionError('rerollDamage');
}

export function mbSacrifice(ctx: DuelCtx, msg: Msg<'mb.shield'>): void {
  const { m, attack, mb } = load(ctx, msg.messageId);
  const me = requireOwn(ctx, mbSheet(ctx, mb.defender));
  if (!mbCanSacrifice(m) || !mbShield(me)) throw new ActionError('reactionExpired');
  requirePending(ctx, m);
  writeValues(ctx, me.id, { [MB_FIELDS.shield]: false });
  const targets = attack.targets.map(({ armor: _a, ...x }): AttackTarget => x);
  save(
    ctx,
    m,
    { ...attack, targets, damage: null, mb: { ...mb, sacrificed: true } },
    m.roll ?? null,
  );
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
  if (mbNumber(me, MB_FIELDS.omens) <= 0) throw new ActionError('luckNone');
  if (!m.roll || !mbOmenUses(me, m).includes(msg.use) || !isLatest(ctx, m.id, me.id))
    throw new ActionError('mbOmenGone');
  requirePending(ctx, m);
  const roll = msg.use === 'reroll' ? rerollD20(m.roll, 'omens', ctx.rng) : m.roll;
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
  const result = settle(ctx, next[msg.use](), source, roll, target, attack);
  // Bogen frisch lesen: Die Rüstung kann sich gerade geändert haben.
  const left = mbNumber(sheetOf(ctx.db, ctx.advId, me.id) ?? me, MB_FIELDS.omens) - 1;
  writeValues(ctx, me.id, { [MB_FIELDS.omens]: left });
  save(ctx, m, { ...attack, ...result }, roll);
}
