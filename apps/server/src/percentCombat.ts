import {
  type ActionCost,
  adjacent,
  characterQuickRolls,
  combatantOf,
  duelDamage,
  duelLevel,
  duelWinner,
  isMeleeSkill,
  meetsNeed,
  metersPerCell,
  modifiedTarget,
  percentArmor,
  percentDamage,
  percentSkill,
  percentSystem,
  pointBlankMeters,
  rangeStep,
  rollDice,
  damageBonus,
  withTens,
  TENS_MAX,
  type AttackDuel,
  type AttackResult,
  type AttackTarget,
  type Character,
  type ClientMessage,
  type Combat,
  type DamageSource,
  type DefenseChoice,
  type DuelDefense,
  type DuelReason,
  type ItemUse,
  type Message,
  type PercentAttack,
  type PercentSystem,
  type Rng,
  type RollResult,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { HELPLESS, attacker, distance, targetCovers } from './attack';
import type { Db } from './db';
import { nameFor } from './knowledge';
import { rolledInDuel, sheetOf } from './percent';
import { getOne, toMessage, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';

/**
 * Kampf mit Prozentwürfen (Call of Cthulhu, Delta Green). Regeln: shared/percentDuel.ts.
 * Nahkampf: Der Angriff wird angesagt, das Ziel wählt die Verteidigung, dann würfelt der Server
 * beide Seiten. Fernkampf und wehrlose Ziele werden sofort ausgewürfelt. Alle Werte liest der
 * Server aus den Bögen; der Client nennt nur den Schnellwurf.
 */

export interface DuelCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  activeSceneId: string | null;
  viewer: Viewer;
  combat: () => Combat;
  commitCombat: (c: Combat) => void;
  /** Sprecher prüfen (Spieler nur eigene) und benennen. */
  speaker: (as: string) => string | null;
  /** Kosten im Kampf und Vorrat; wirft, wenn etwas fehlt. */
  pay: (as: string, cost: ActionCost, use: ItemUse | undefined) => void;
  /** Angriff verrät den Versteckten. */
  reveal: (as: string) => void;
  post: (m: NewMessage) => Message;
  rng: Rng;
}

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;

const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };
/** Waffenlos, wenn der Bogen keinen Nahkampfangriff hat. */
const UNARMED: Record<PercentSystem, { skill: string; damage: string }> = {
  coc7: { skill: 'brawl', damage: '1d3' },
  deltagreen: { skill: 'unarmed', damage: '1d4-1' },
};

interface Weapon {
  label?: string;
  attack: PercentAttack;
  source: DamageSource;
  use?: ItemUse;
}

const expired = (): never => {
  throw new ActionError('reactionExpired');
};

/** Prozentangriffe eines Bogens mit Schaden. */
const weaponsOf = (c: Character): Weapon[] => {
  const rolls = characterQuickRolls(c);
  return rolls.flatMap((q, i): Weapon[] => {
    if (!q.percent) return [];
    const { impale, lethality, dice } = q.percent;
    const damage = percentDamage(rolls, i);
    return [
      {
        label: q.label,
        attack: q.percent,
        source: { damage, dice, impale, lethality },
        use: q.use,
      },
    ];
  });
};

function unarmed(c: Character, system: PercentSystem): Weapon {
  const { skill, damage } = UNARMED[system];
  return {
    attack: { value: percentSkill(c, skill), melee: isMeleeSkill(skill), skill },
    source: { damage: `${damage}${damageBonus(c)}`, dice: damage },
  };
}

/** Bogen und System des Angreifers bzw. Ziels, sonst null. */
function fighter(ctx: DuelCtx, id: string): { sheet: Character; system: PercentSystem } | null {
  const sheet = sheetOf(ctx.db, ctx.advId, id);
  const system = sheet && percentSystem(sheet.templateId);
  return system ? { sheet, system } : null;
}

const helpless = (t: Token): boolean => t.conditions.some((c) => HELPLESS.includes(c));

interface Situation {
  steps: number;
  need?: AttackDuel['need'];
  reasons: DuelReason[];
}

/** Entfernung und Deckung: sperrt den Angriff oder macht ihn leichter bzw. schwerer. */
function situationOf(
  ctx: DuelCtx,
  scene: Scene | null,
  from: Token[],
  target: Token,
  who: { sheet: Character; system: PercentSystem; attack: PercentAttack },
  cover: Msg<'percent.attack'>['cover'],
): Situation {
  const plain: Situation = { steps: 0, reasons: [] };
  if (!scene || !from.length) return plain;
  const { attack, sheet, system } = who;
  const name = nameFor(ctx.viewer, target);
  const dist = distance(scene, from, target);
  if (attack.melee) {
    // Wie weit Tentakel reichen, weiß nur die SL.
    if (ctx.viewer.role !== 'gm' && !from.some((t) => adjacent(t, target, scene.gridSize)))
      throw new ActionError('outOfReach', { name, dist, reach: metersPerCell(scene) });
    return plain;
  }
  const behind = targetCovers(scene, from, [target], cover ?? 'auto').get(target.id) ?? 'none';
  if (behind === 'total') throw new ActionError('totalCover', { name });
  const far = attack.range ? rangeStep(attack.range, dist) : 0;
  if (far === null)
    throw new ActionError('outOfRange', {
      name,
      dist,
      range: attack.range!.length > 1 ? attack.range!.at(-1)! : attack.range![0]! * 4,
    });
  const farReason: DuelReason[] = far === 0 ? [] : [far === 1 ? 'far' : 'veryFar'];
  // Delta Green: Abzug für Entfernung; Deckung zählt dort als Panzerung (SL).
  if (system === 'deltagreen') return { steps: -far, reasons: farReason };
  const close =
    attack.skill !== 'throw' && dist <= pointBlankMeters(Number(sheet.values['dex']) || 0);
  const covered = behind !== 'none';
  return {
    steps: (close ? 1 : 0) - (covered ? 1 : 0),
    ...(far ? { need: far === 1 ? ('hard' as const) : ('extreme' as const) } : {}),
    reasons: [
      ...farReason,
      ...(close ? ['pointBlank' as const] : []),
      ...(covered ? ['cover' as const] : []),
    ],
  };
}

const clampSteps = (n: number): number => Math.max(-TENS_MAX, Math.min(TENS_MAX, n));

interface Attack {
  as: string;
  name: string | null;
  label: string;
  hidden: boolean;
  weapon: Weapon;
  sheet: Character;
  system: PercentSystem;
  from: Token[];
  target: Token;
  /** Ziel (bzw. Angreifer) für Spieler unsichtbar. */
  secret: (t: Token) => boolean;
  situation: Situation;
  sceneId: string | null;
  author?: Pick<Message, 'authorId' | 'authorName'>;
}

const targetEntry = (a: Attack, t: Token, outcome: AttackTarget['outcome']): AttackTarget => ({
  tokenId: t.id,
  name: t.name,
  ac: null,
  outcome,
  ...(a.secret(t) ? { secret: true } : {}),
});

function duelBase(ctx: DuelCtx, a: Attack): AttackDuel {
  const { need, reasons } = a.situation;
  const sheet = fighter(ctx, a.target.id)?.sheet;
  const owner = a.target.ownerPlayerId ?? sheet?.ownerPlayerId;
  return {
    system: a.system,
    melee: a.weapon.attack.melee,
    ...(need ? { need } : {}),
    ...(reasons.length ? { reasons } : {}),
    ...(a.sheet.ownerPlayerId ? {} : { gmAttacker: true as const }),
    ...(sheet?.ownerPlayerId ? {} : { gmDefender: true as const }),
    ...(owner ? { owner } : {}),
  };
}

/** „Klauen (40 %)“: Der Wert von Kreaturen bleibt aus dem Protokoll. */
const plainLabel = (label: string): string => label.replace(/ \(\d{1,3} ?%\)$/, '');

function postAttack(
  ctx: DuelCtx,
  a: Attack,
  attack: Omit<AttackResult, 'kind'>,
  roll: { roll: RollResult; target: number } | null,
): Message {
  return ctx.post({
    kind: roll ? 'roll' : 'chat',
    text: plainLabel(a.label),
    roll: roll?.roll ?? null,
    target: roll?.target ?? null,
    hidden: a.hidden,
    characterName: a.name,
    who: { speaker: a.as },
    sceneId: a.sceneId,
    about: [a.target.id, a.as],
    attack: { ...attack, kind: a.weapon.attack.melee ? 'melee' : 'ranged' },
    ...(a.author ? { author: a.author } : {}),
  });
}

/** Angriff aus Bogen, Karte und Ziel zusammenstellen; wirft, wenn er nicht möglich ist. */
function planAttack(
  ctx: DuelCtx,
  req: Omit<Msg<'percent.attack'>, 'type'>,
  scene: Scene | null,
): Omit<Attack, 'author' | 'name' | 'hidden'> {
  const who = fighter(ctx, req.as);
  const weapon = who && weaponsOf(who.sheet).find((w) => w.label === req.label);
  if (!who || !weapon) throw new ActionError('percentNoAttack');
  const vis = visibilityContext(scene?.id ?? null, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const target = getOne(ctx.db, 'tokens', toToken, req.targetId, ctx.advId);
  if (!target || !visibleEntity(ctx.viewer, 'token', target, vis))
    throw new ActionError('notFound', { what: 'token' });
  const from = attacker(ctx, scene, req.as).tokens;
  const situation = situationOf(
    ctx,
    scene,
    from,
    target,
    { ...who, attack: weapon.attack },
    req.cover,
  );
  return {
    as: req.as,
    label: req.label,
    weapon,
    ...who,
    from,
    target,
    secret: (t) => !visibleEntity(ANY_PLAYER, 'token', t, vis),
    situation: { ...situation, steps: clampSteps(situation.steps + (req.tens ?? 0)) },
    sceneId: scene?.id ?? null,
  };
}

/** Angriff ansagen; Fernkampf und wehrlose Ziele sofort auswürfeln. */
export function declareAttack(ctx: DuelCtx, msg: Msg<'percent.attack'>): void {
  const name = ctx.speaker(msg.as);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  const a: Attack = { ...planAttack(ctx, msg, scene), name, hidden: Boolean(msg.hidden) };
  const spend = () => {
    ctx.pay(a.as, 'attack', a.weapon.use);
    ctx.reveal(a.as);
  };
  const defender = fighter(ctx, a.target.id)?.sheet.id;
  if (!a.weapon.attack.melee || helpless(a.target) || !defender) {
    resolve(ctx, a, 'none', spend);
    return;
  }
  spend();
  const duel: AttackDuel = {
    ...duelBase(ctx, a),
    open: true,
    defender,
    pending: { as: a.as, label: a.label, tens: a.situation.steps },
  };
  postAttack(
    ctx,
    a,
    { targets: [targetEntry(a, a.target, 'miss')], damage: null, crit: false, duel },
    null,
  );
}

/** Verteidigung wählen und den angesagten Angriff auswürfeln. */
export function defendAttack(ctx: DuelCtx, msg: Msg<'percent.defend'>): void {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(msg.messageId, ctx.advId) as Record<string, unknown> | undefined;
  const m = row && toMessage(row);
  if (!m || !visibleMessage(ctx.viewer, m)) throw new ActionError('notFound', { what: 'message' });
  const { duel, targets } = m.attack ?? {};
  const target = targets?.[0] && getOne(ctx.db, 'tokens', toToken, targets[0].tokenId, ctx.advId);
  if (!duel?.open || !duel.pending || !m.attack || !target) return expired();
  const me = fighter(ctx, target.id);
  const { viewer } = ctx;
  if (
    viewer.role !== 'gm' &&
    target.ownerPlayerId !== viewer.playerId &&
    me?.sheet.ownerPlayerId !== viewer.playerId
  )
    throw new ActionError('forbidden');
  const { as, label, tens } = duel.pending;
  const who = fighter(ctx, as);
  const weapon = who && weaponsOf(who.sheet).find((w) => w.label === label);
  // Angreifer oder Waffe inzwischen gelöscht.
  if (!who || !weapon) return expired();
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  const vis = visibilityContext(scene?.id ?? null, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const a: Attack = {
    as,
    name: m.characterName,
    label,
    hidden: m.hidden,
    weapon,
    ...who,
    from: attacker(ctx, scene, as).tokens,
    target,
    secret: (t) => !visibleEntity(ANY_PLAYER, 'token', t, vis),
    situation: { steps: tens, need: duel.need, reasons: duel.reasons ?? [] },
    sceneId: target.sceneId,
    author: { authorId: m.authorId, authorName: m.authorName },
  };
  const defender = me && !helpless(target) ? me : null;
  const fightWith =
    defender && msg.choice === 'fight' ? counterWeapon(defender, msg.label) : undefined;
  // Ansage schließen: Ein zweiter Klick findet nichts Offenes mehr.
  const { open: _open, pending: _pending, defender: _defender, ...closed } = duel;
  const attack = { ...m.attack, duel: closed };
  const close = () => {
    ctx.db.prepare('UPDATE messages SET attack = ? WHERE id = ?').run(JSON.stringify(attack), m.id);
    ctx.rooms.broadcastMessage(ctx.advId, { ...m, attack });
  };
  resolve(ctx, a, defender ? msg.choice : 'none', close, fightWith);
}

function counterWeapon(
  me: { sheet: Character; system: PercentSystem },
  label: string | undefined,
): Weapon {
  const melee = weaponsOf(me.sheet).filter((w) => w.attack.melee);
  if (!label) return melee[0] ?? unarmed(me.sheet, me.system);
  const found = melee.find((w) => w.label === label);
  if (!found) throw new ActionError('percentNoAttack');
  return found;
}

const markField = (roll: RollResult, field: string | undefined): RollResult =>
  field ? { ...roll, percent: { field } } : roll;

function rollDefense(
  ctx: DuelCtx,
  a: Attack,
  choice: DefenseChoice,
  weapon: Weapon | undefined,
): DuelDefense | null {
  const me = fighter(ctx, a.target.id);
  if (!me || choice === 'none') return null;
  const target = weapon ? weapon.attack.value : percentSkill(me.sheet, 'dodge');
  const roll = markField(rollDice('d100', ctx.rng), weapon ? weapon.attack.skill : 'dodge');
  return {
    choice,
    ...(weapon?.label ? { weapon: plainLabel(weapon.label) } : {}),
    roll,
    target,
    level: duelLevel(me.system, roll.total, target),
  };
}

/**
 * Beide Seiten würfeln, vergleichen, Schaden bestimmen und ins Protokoll schreiben. `commit` bezahlt
 * bzw. schließt die Ansage erst, wenn alles gewürfelt ist: Ein Fehler lässt nichts Halbes zurück.
 */
function resolve(
  ctx: DuelCtx,
  a: Attack,
  choice: DefenseChoice,
  commit: () => void,
  counterWith?: Weapon,
): void {
  const combat = ctx.combat();
  const place = combat.active ? combatantOf(combat, a.target) : undefined;
  const { melee, value, skill } = a.weapon.attack;
  const outnumbered = a.system === 'coc7' && melee && !!place?.defended;
  const steps = clampSteps(a.situation.steps + (outnumbered ? 1 : 0));
  const target = modifiedTarget(a.system, value, steps);
  const expression = a.system === 'coc7' ? withTens('d100', steps) : 'd100';
  const roll = markField(rollDice(expression, ctx.rng), skill);
  const level = duelLevel(a.system, roll.total, target);
  const { need, reasons } = a.situation;
  const defense = rollDefense(ctx, a, choice, counterWith);
  const winner = duelWinner(
    a.system,
    { level: meetsNeed(level, need) ? level : 0, total: roll.total },
    defense?.roll ? { level: defense.level, total: defense.roll.total } : null,
    choice,
  );
  const hit =
    winner === 'attacker'
      ? duelDamage(a.system, a.weapon.source, { level, need, initiated: true }, ctx.rng)
      : winner === 'defender' && defense && counterWith
        ? duelDamage(
            a.system,
            counterWith.source,
            { level: defense.level, initiated: false },
            ctx.rng,
          )
        : null;
  const crit = !!hit?.extreme || (winner === 'attacker' && level === 4);
  const armorOf = (sheet: Character | undefined) => {
    const armor = sheet ? percentArmor(sheet) : 0;
    return armor ? { armor } : {};
  };
  const targets: AttackTarget[] = [
    {
      ...targetEntry(a, a.target, winner === 'attacker' ? (crit ? 'crit' : 'hit') : 'miss'),
      ...(winner === 'attacker' ? armorOf(fighter(ctx, a.target.id)?.sheet) : {}),
    },
    ...(winner === 'defender' ? [counterEntry(a, armorOf(a.sheet))] : []),
  ];
  const all: DuelReason[] = [...reasons, ...(outnumbered ? ['outnumbered' as const] : [])];
  const duel: AttackDuel = {
    ...duelBase(ctx, a),
    ...(all.length ? { reasons: all } : {}),
    level,
    ...(defense ? { defense } : {}),
    ...(winner === 'defender' ? { counter: true } : {}),
    ...(hit?.extreme ? { extreme: true } : {}),
    ...(hit?.lethality ? { lethality: hit.lethality } : {}),
  };
  commit();
  const sent = postAttack(
    ctx,
    a,
    { targets, damage: hit?.damage ?? null, crit, duel },
    { roll, target },
  );
  rolledInDuel(ctx, sent, a.sheet.id, roll, target);
  const me = fighter(ctx, a.target.id);
  if (me && defense?.roll && defense.target !== null)
    rolledInDuel(ctx, sent, me.sheet.id, defense.roll, defense.target);
  if (defense && place && !place.defended)
    ctx.commitCombat({
      ...combat,
      combatants: combat.combatants.map((c) => (c.id === place.id ? { ...c, defended: true } : c)),
    });
}

/** Zurückgeschlagen: Der Angreifer steht als Getroffener in der Liste (auch ohne Figur). */
function counterEntry(a: Attack, armor: { armor?: number }): AttackTarget {
  const [figure] = a.from;
  if (figure) return { ...targetEntry(a, figure, 'hit'), ...armor };
  return { tokenId: '', name: a.sheet.name, ac: null, outcome: 'hit', ...armor };
}
