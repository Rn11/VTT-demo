import {
  type ActionCost,
  adjacent,
  characterQuickRolls,
  BURST_LETHALITY,
  firePlan,
  loseAim,
  duelDamage,
  duelDice,
  byHand,
  handRng,
  percentHand,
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
  type Combatant,
  type DamageSource,
  type DefenseChoice,
  type DuelDefense,
  type DuelLevel,
  type DuelReason,
  type HandPart,
  type HandThrow,
  type FireMode,
  type ItemUse,
  type Message,
  type PercentAttack,
  type PercentManeuver,
  type PercentSystem,
  type Rng,
  type RollResult,
  type Scene,
  type Token,
  effectSources,
  effectStep,
  effectTerm,
} from '@vtt/shared';
import { effectsOf } from './effects';
import { partRng, partThrows, type Hand } from './handDice';
import { ActionError, type NewMessage } from './actions';
import { HELPLESS, attacker, distance, targetCovers } from './attack';
import type { Db } from './db';
import { nameFor } from './knowledge';
import { rolledInDuel, sheetOf } from './percent';
import { applyManeuver, heldWeapon, patchPlace, placeOf } from './percentEffects';
import { maneuverWeapon } from './percentManeuver';
import { getOne, parseJson, toMessage, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';
import { owns } from './standIn';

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
  /** Reichen Aktion und Vorrat? Wirft sonst, bucht nichts. */
  payable: (as: string, cost: ActionCost, use: ItemUse | undefined) => void;
  pay: (as: string, cost: ActionCost, use: ItemUse | undefined) => void;
  /** Angriff verrät den Versteckten. */
  reveal: (as: string) => void;
  post: (m: NewMessage) => Message;
  rng: Rng;
  hand?: Hand | undefined;
}

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;

const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };
/** Waffenlos, wenn der Bogen keinen Nahkampfangriff hat. */
const UNARMED: Record<PercentSystem, { skill: string; damage: string }> = {
  coc7: { skill: 'brawl', damage: '1d3' },
  deltagreen: { skill: 'unarmed', damage: '1d4-1' },
};

export interface Weapon {
  label?: string;
  attack: PercentAttack;
  source: DamageSource;
  use?: ItemUse;
}

const expired = (): never => {
  throw new ActionError('reactionExpired');
};

/** Waffe samt Schaden aus eigenen Effekten der Figur. */
function boosted(ctx: DuelCtx, id: string, w: Weapon): Weapon {
  const term = effectTerm(effectsOf(ctx, id), 'damage');
  const { damage } = w.source;
  return term && damage ? { ...w, source: { ...w.source, damage: damage + term } } : w;
}

/** Prozentangriffe eines Bogens mit Schaden. */
export const weaponsOf = (c: Character): Weapon[] => {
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

export function unarmed(c: Character, system: PercentSystem): Weapon {
  const { skill, damage } = UNARMED[system];
  return {
    attack: { value: percentSkill(c, skill), melee: isMeleeSkill(skill), skill },
    source: { damage: `${damage}${damageBonus(c)}`, dice: damage },
  };
}

/** Bogen und System des Angreifers bzw. Ziels, sonst null. */
export function fighter(
  ctx: DuelCtx,
  id: string,
): { sheet: Character; system: PercentSystem } | null {
  const sheet = sheetOf(ctx.db, ctx.advId, id);
  const system = sheet && percentSystem(sheet.templateId);
  return system ? { sheet, system } : null;
}

export const helpless = (t: Token): boolean => t.conditions.some((c) => HELPLESS.includes(c));

interface Situation {
  steps: number;
  need?: AttackDuel['need'];
  reasons: DuelReason[];
}

/** Entfernung und Deckung: sperrt den Angriff oder macht ihn leichter bzw. schwerer. */
export function situationOf(
  ctx: DuelCtx,
  scene: Scene | null,
  from: Token[],
  target: Token,
  who: { sheet: Character; system: PercentSystem; attack: PercentAttack },
  cover: Msg<'percent.attack'>['cover'],
): Situation {
  // Liegende trifft man im Nahkampf leichter (Call of Cthulhu), aus der Ferne schwerer.
  const prone = target.conditions.includes('prone');
  const easier = prone && who.attack.melee && who.system === 'coc7';
  const plain: Situation = { steps: easier ? 1 : 0, reasons: easier ? ['prone'] : [] };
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
  if (system === 'deltagreen')
    return {
      steps: -far - (prone ? 1 : 0),
      reasons: [...farReason, ...(prone ? ['prone' as const] : [])],
    };
  const close =
    attack.skill !== 'throw' && dist <= pointBlankMeters(Number(sheet.values['dex']) || 0);
  const covered = behind !== 'none';
  return {
    steps: (close ? 1 : 0) - (covered ? 1 : 0) - (prone && !close ? 1 : 0),
    ...(far ? { need: far === 1 ? ('hard' as const) : ('extreme' as const) } : {}),
    reasons: [
      ...farReason,
      ...(close ? ['pointBlank' as const] : []),
      ...(covered ? ['cover' as const] : []),
      ...(prone && !close ? ['prone' as const] : []),
    ],
  };
}

export const clampSteps = (n: number): number => Math.max(-TENS_MAX, Math.min(TENS_MAX, n));

const isHeld = (t: Token): boolean => t.conditions.includes('grappled');

/** In diesem Zug handlungsfähig? Die SL darf immer. */
export function mayAct(ctx: DuelCtx, a: Pick<Attack, 'from' | 'sheet' | 'system'>): void {
  if (ctx.viewer.role === 'gm') return;
  const { name } = a.sheet;
  if (placeOf(ctx.combat(), a.from, a.sheet.id)?.dove)
    throw new ActionError('percentDove', { name });
  if (a.system === 'deltagreen' && a.sheet.conditions.includes('grappled'))
    throw new ActionError('percentHeld', { name });
}

/** Was am Angreifer selbst liegt: gezielt (letzter Zug), festgehalten, mehrere Schüsse. */
export function ownSteps(
  ctx: DuelCtx,
  a: Pick<Attack, 'from' | 'sheet' | 'system' | 'weapon' | 'fire'>,
): Situation {
  const { melee, value } = a.weapon.attack;
  const ready = placeOf(ctx.combat(), a.from, a.sheet.id)?.aim === 'ready';
  const aimed = ready && (!melee || a.system === 'deltagreen');
  const held = a.system === 'coc7' && a.sheet.conditions.includes('grappled');
  const { penalty } = firePlan(a.fire, value);
  const fx = effectsOf(ctx, a.from.length === 1 ? a.from[0]!.id : a.sheet.id);
  const shownFx = effectSources(fx, 'attack').some((x) => !x.secret);
  return {
    steps: (aimed ? 1 : 0) - (held ? 1 : 0) - penalty + effectStep(fx, 'attack'),
    reasons: [
      ...(aimed ? ['aimed' as const] : []),
      ...(held ? ['held' as const] : []),
      ...(penalty ? ['shots' as const] : []),
      ...(shownFx ? ['effect' as const] : []),
    ],
  };
}

export interface Attack {
  as: string;
  name: string | null;
  label: string;
  hidden: boolean;
  /** Manöver statt Schaden. */
  maneuver?: PercentManeuver;
  fire?: FireMode;
  weapon: Weapon;
  sheet: Character;
  system: PercentSystem;
  from: Token[];
  target: Token;
  /** Ziel (bzw. Angreifer) für Spieler unsichtbar. */
  secret: (t: Token) => boolean;
  situation: Situation;
  /** Schritte für die Frage nach echten Würfeln, wenn `situation` Geheimes enthält (Statur). */
  askSteps?: number;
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
    ...(a.maneuver ? { maneuver: a.maneuver } : {}),
    ...(a.sheet.ownerPlayerId ? {} : { gmAttacker: true as const }),
    ...(sheet?.ownerPlayerId ? {} : { gmDefender: true as const }),
    ...(owner ? { owner } : {}),
  };
}

const MANEUVER_KEY: Record<PercentManeuver, string> = {
  prone: 'logPmProne',
  disarm: 'logPmDisarm',
  hold: 'logPmHold',
  escape: 'logPmEscape',
};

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
    ...(a.maneuver ? { i18n: { key: MANEUVER_KEY[a.maneuver], params: {} } } : {}),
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

/** Figur für Spieler unsichtbar? */
export function secretFor(ctx: DuelCtx, scene: Scene | null): (t: Token) => boolean {
  const vis = visibilityContext(scene?.id ?? null, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  return (t) => !visibleEntity(ANY_PLAYER, 'token', t, vis);
}

/** Angriff aus Bogen, Karte und Ziel zusammenstellen; wirft, wenn er nicht möglich ist. */
function planAttack(
  ctx: DuelCtx,
  req: Omit<Msg<'percent.attack'>, 'type'>,
  scene: Scene | null,
): Omit<Attack, 'author' | 'name' | 'hidden'> {
  const who = fighter(ctx, req.as);
  const plain = who && weaponsOf(who.sheet).find((w) => w.label === req.label);
  if (!who || !plain) throw new ActionError('percentNoAttack');
  const weapon = boosted(ctx, req.as, plain);
  const vis = visibilityContext(scene?.id ?? null, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const target = getOne(ctx.db, 'tokens', toToken, req.targetId, ctx.advId);
  if (!target || !visibleEntity(ctx.viewer, 'token', target, vis))
    throw new ActionError('notFound', { what: 'token' });
  if (req.fire && !weapon.attack.fire?.includes(req.fire)) throw new ActionError('percentNoFire');
  const from = attacker(ctx, scene, req.as).tokens;
  const own = { ...who, from, weapon, fire: req.fire };
  mayAct(ctx, own);
  const mine = ownSteps(ctx, own);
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
    ...(req.fire ? { fire: req.fire } : {}),
    secret: secretFor(ctx, scene),
    situation: {
      ...situation,
      steps: clampSteps(situation.steps + mine.steps + (req.tens ?? 0)),
      reasons: [...situation.reasons, ...mine.reasons],
    },
    sceneId: scene?.id ?? null,
  };
}

/** Angriff ansagen; Fernkampf und wehrlose Ziele sofort auswürfeln. */
export function declareAttack(ctx: DuelCtx, msg: Msg<'percent.attack'>): void {
  const name = ctx.speaker(msg.as);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  announce(ctx, { ...planAttack(ctx, msg, scene), name, hidden: Boolean(msg.hidden) });
}

const mine = (a: Attack) => ({ tokens: a.from, sheetId: a.sheet.id });

type Use = NonNullable<Weapon['use']>;
const shotUse = (a: Attack, use: Use): Use => {
  const { rolls, rounds } = firePlan(a.fire, a.weapon.attack.value);
  return { ...use, times: rolls * rounds };
};

/** Bezahlen (Aktion, Munition), Versteck verraten, Zielen verbrauchen. */
export function spendAttack(ctx: DuelCtx, a: Attack): void {
  const { use, label } = a.weapon;
  ctx.pay(a.as, 'attack', use && shotUse(a, use));
  ctx.reveal(a.as);
  patchPlace(ctx, mine(a), (c) => ({ ...loseAim(c), ...(label ? { wields: label } : {}) }));
}

/**
 * Kann sich das Ziel in Deckung werfen? Nur im Kampf, einmal bis zum eigenen Zug, und nicht, wenn
 * es überrascht ist oder den Schützen nicht bemerkt hat.
 */
function mayDive(ctx: DuelCtx, a: Attack): boolean {
  const place = placeOf(ctx.combat(), [a.target]);
  if (!place || place.dive || place.surprised) return false;
  return !a.from.some((t) => t.conditions.includes('hidden')) && !a.from.some(a.secret);
}

/** Ausdruck und Ziel des `i`-ten Wurfs in der jetzigen Lage. */
function shotPlan(a: Attack, i: number, place: Combatant | undefined, covered: boolean) {
  const { melee, value } = a.weapon.attack;
  const outnumbered = a.system === 'coc7' && melee && a.maneuver !== 'escape' && !!place?.defended;
  const rising = firePlan(a.fire, value).rising ? i : 0;
  const steps = clampSteps(a.situation.steps + (outnumbered ? 1 : 0) - (covered ? 1 : 0) - rising);
  return {
    outnumbered,
    rising,
    target: modifiedTarget(a.system, value, steps),
    expression: a.system === 'coc7' ? withTens('d100', steps) : 'd100',
  };
}

/** Schadenswürfel, die der Angreifer zu jedem Schuss gleich mitwirft. */
const shotDamage = (a: Attack): string | undefined =>
  a.maneuver
    ? undefined
    : duelDice(a.system, sourceOf(a), firePlan(a.fire, a.weapon.attack.value).rounds);

/** Echte Würfel des Angreifers: alle Schüsse samt Schaden auf einmal, bevor etwas gebucht ist. */
export function askAttack(ctx: DuelCtx, a: Attack): HandThrow[] | null {
  if (!ctx.hand) return null;
  const { use } = a.weapon;
  ctx.payable(a.as, 'attack', use && shotUse(a, use));
  const place = placeOf(ctx.combat(), [a.target]);
  const damage = shotDamage(a);
  const { rolls } = firePlan(a.fire, a.weapon.attack.value);
  const known: Attack = {
    ...a,
    situation: { ...a.situation, steps: a.askSteps ?? a.situation.steps },
  };
  const covered = !a.weapon.attack.melee && place?.dive === 'ok';
  const parts = Array.from({ length: rolls }, (_, i): HandPart[] => [
    { part: 'attack', expression: shotPlan(known, i, place, covered).expression },
    ...(damage ? [{ part: 'damage' as const, expression: damage }] : []),
  ]);
  return ctx.hand.take(parts.flat(), a.sheet.name);
}

/** Echte Würfel des Verteidigers: Abwehr und beim Zurückschlagen der Schaden. */
function askDefense(
  ctx: DuelCtx,
  a: Attack,
  me: { sheet: Character; system: PercentSystem },
  counterWith: Weapon | undefined,
): HandThrow[] | null {
  const damage = counterWith && duelDice(a.system, counterWith.source);
  const parts: HandPart[] = [
    { part: 'roll', expression: defenseExpression(a, me.system) },
    ...(damage ? [{ part: 'damage' as const, expression: damage }] : []),
  ];
  return ctx.hand?.take(parts, me.sheet.name) ?? null;
}

/** Ansagen und auf das Ziel warten; wer sich nicht wehren kann, wird sofort getroffen. */
export function announce(ctx: DuelCtx, a: Attack): void {
  const me = fighter(ctx, a.target.id);
  const defender = me?.sheet.id;
  // Festgehalten in Delta Green: nur noch losreißen.
  const pinned = me?.system === 'deltagreen' && isHeld(a.target);
  const waits = a.weapon.attack.melee || mayDive(ctx, a);
  const thrown = askAttack(ctx, a);
  if (!waits || helpless(a.target) || pinned || !defender) {
    resolve(ctx, a, 'none', () => spendAttack(ctx, a), { thrown });
    return;
  }
  spendAttack(ctx, a);
  const duel: AttackDuel = {
    ...duelBase(ctx, a),
    open: true,
    defender,
    pending: {
      as: a.as,
      label: a.label,
      tens: a.situation.steps,
      ...(a.fire ? { fire: a.fire } : {}),
    },
  };
  const { id } = postAttack(
    ctx,
    a,
    { targets: [targetEntry(a, a.target, 'miss')], damage: null, crit: false, duel },
    null,
  );
  // Bleibt auf dem Server, auch vor der SL: Niemand soll sich nach dem Wurf des Gegners verteidigen.
  if (thrown)
    ctx.db.prepare('UPDATE messages SET hand = ? WHERE id = ?').run(JSON.stringify(thrown), id);
}

/** Die letzte Wurfwaffe ist beim Ansagen schon bezahlt und zählt trotzdem noch. */
const withThrown = (c: Character): Character => ({
  ...c,
  items: c.items.map((it) => (it.qty > 0 ? it : { ...it, qty: 1 })),
});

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
    !owns(viewer, target.ownerPlayerId) &&
    !owns(viewer, me?.sheet.ownerPlayerId)
  )
    throw new ActionError('forbidden');
  // Schüssen weicht man nicht aus, und vor Fäusten hilft keine Deckung.
  if (msg.choice !== 'none' && (msg.choice === 'dive') === duel.melee)
    throw new ActionError('forbidden');
  const { as, label, tens, fire } = duel.pending;
  const who = fighter(ctx, as);
  const { maneuver } = duel;
  const weapon =
    who &&
    (maneuver
      ? maneuverWeapon(who.sheet, who.system)
      : weaponsOf(withThrown(who.sheet)).find((w) => w.label === label));
  // Angreifer oder Waffe inzwischen gelöscht.
  if (!who || !weapon) return expired();
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  const a: Attack = {
    as,
    name: m.characterName,
    label,
    hidden: m.hidden,
    ...(maneuver ? { maneuver } : {}),
    ...(fire ? { fire } : {}),
    weapon: maneuver ? weapon : boosted(ctx, as, weapon),
    ...who,
    from: attacker(ctx, scene, as).tokens,
    target,
    secret: secretFor(ctx, scene),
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
    ctx.db
      .prepare('UPDATE messages SET attack = ?, hand = NULL WHERE id = ?')
      .run(JSON.stringify(attack), m.id);
    ctx.rooms.broadcastMessage(ctx.advId, { ...m, attack });
  };
  // Zwei Schützen auf einmal: Der erste Sprung gilt auch für den zweiten Schuss.
  const dived = msg.choice === 'dive' && !!placeOf(ctx.combat(), [target])?.dive;
  const guard = defender && !dived && msg.choice !== 'none' ? defender : null;
  resolve(ctx, a, guard ? msg.choice : 'none', close, {
    counterWith: fightWith,
    thrown: parseJson<HandThrow[] | null>(row['hand'], null),
    guard: guard && askDefense(ctx, a, guard, fightWith),
  });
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

/** Festgehalten: ein Strafwürfel auf alles (Call of Cthulhu). */
const defenseExpression = (a: Attack, system: PercentSystem): string =>
  system === 'coc7' && isHeld(a.target) ? withTens('d100', -1) : 'd100';

function rollDefense(
  ctx: DuelCtx,
  a: Attack,
  choice: DefenseChoice,
  { counterWith: weapon, guard = null }: DuelThrows,
): DuelDefense | null {
  const me = fighter(ctx, a.target.id);
  if (!me || choice === 'none') return null;
  const target = weapon ? weapon.attack.value : percentSkill(me.sheet, 'dodge');
  const fallen = rollDice(defenseExpression(a, me.system), partRng(guard, 0, ctx.rng));
  const roll = markField(guard ? byHand(fallen) : fallen, weapon ? weapon.attack.skill : 'dodge');
  return {
    choice,
    ...(weapon?.label ? { weapon: plainLabel(weapon.label) } : {}),
    roll,
    target,
    level: duelLevel(me.system, roll.total, target),
  };
}

/** Schadensquelle samt Feuerart: Feuerstöße in Delta Green würfeln Tödlichkeit. */
function sourceOf(a: Attack): DamageSource {
  const { source } = a.weapon;
  if (a.system !== 'deltagreen' || !a.fire) return source;
  return { ...source, lethality: Math.max(source.lethality ?? 0, BURST_LETHALITY) };
}

/** Schaden des Siegers; Manöver richten selbst keinen an, Losreißen auch keinen Gegenschaden. */
function damageOf(
  a: Attack,
  winner: 'attacker' | 'defender' | null,
  level: DuelLevel,
  defense: DuelDefense | null,
  counterWith: Weapon | undefined,
  rng: { attacker: Rng; defender: Rng },
): ReturnType<typeof duelDamage> | null {
  if (winner === 'attacker') {
    if (a.maneuver) return null;
    const { rounds } = firePlan(a.fire, a.weapon.attack.value);
    const hit = { level, need: a.situation.need, initiated: true, rounds };
    return duelDamage(a.system, sourceOf(a), hit, rng.attacker);
  }
  if (winner !== 'defender' || !defense || !counterWith || a.maneuver === 'escape') return null;
  const hit = { level: defense.level, initiated: false };
  return duelDamage(a.system, counterWith.source, hit, rng.defender);
}

/** Kugeln des Wurfs `i` fürs Protokoll. */
function fireNote(a: Attack, i: number, hits: number | undefined): Pick<AttackDuel, 'fire'> {
  if (!a.fire) return {};
  const { rolls, rounds } = firePlan(a.fire, a.weapon.attack.value);
  return {
    fire: {
      mode: a.fire,
      rounds,
      ...(rolls > 1 ? { shot: i + 1, of: rolls } : {}),
      ...(hits ? { hits } : {}),
    },
  };
}

/** Was beide Seiten mitbringen: Waffe des Verteidigers und eingetragene echte Würfel. */
export interface DuelThrows {
  counterWith?: Weapon | undefined;
  /** Angreifer, siehe `askAttack`. */
  thrown?: HandThrow[] | null;
  /** Verteidiger, siehe `askDefense`. */
  guard?: HandThrow[] | null;
}

/**
 * Beide Seiten würfeln, vergleichen, Schaden bestimmen und ins Protokoll schreiben. `commit` bezahlt
 * bzw. schließt die Ansage erst, wenn der erste Wurf steht: Ein Fehler lässt nichts Halbes zurück.
 */
export function resolve(
  ctx: DuelCtx,
  a: Attack,
  choice: DefenseChoice,
  commit: () => void,
  throws: DuelThrows = {},
): void {
  const place = placeOf(ctx.combat(), [a.target]);
  // Der Sprung in Deckung kommt vor dem Schuss, jede andere Abwehr nach dem Angriffswurf.
  const dive = choice === 'dive' ? rollDefense(ctx, a, choice, throws) : null;
  const { rolls } = firePlan(a.fire, a.weapon.attack.value);
  const [defense] = Array.from({ length: rolls }, (_, i) =>
    resolveShot(ctx, a, { i, choice, place, dive, commit, throws }),
  );
  if (!defense || a.maneuver === 'escape') return;
  patchPlace(ctx, { tokens: [a.target] }, (c) => ({
    ...loseAim(c),
    ...(choice === 'dive'
      ? { dive: defense.level > 0 ? ('ok' as const) : ('fail' as const) }
      : { defended: true }),
  }));
}

/** Ein Wurf des Angreifers (bei mehreren Schüssen der `i`-te) gegen die gewürfelte Verteidigung. */
function resolveShot(
  ctx: DuelCtx,
  a: Attack,
  o: {
    i: number;
    choice: DefenseChoice;
    /** Kampfeintrag des Ziels vor dem Angriff. */
    place: Combatant | undefined;
    /** Gewürfelter Sprung in Deckung. */
    dive: DuelDefense | null;
    commit: () => void;
    throws: DuelThrows;
  },
): DuelDefense | null {
  const { i, choice, place, dive } = o;
  const { counterWith, thrown = null, guard = null } = o.throws;
  const { melee, skill } = a.weapon.attack;
  const covered = !melee && (choice === 'dive' ? !!dive && dive.level > 0 : place?.dive === 'ok');
  const { outnumbered, rising, target, expression } = shotPlan(a, i, place, covered);
  // Je Schuss ein Angriff und, wenn es welchen gibt, ein Schaden.
  const at = i * (shotDamage(a) ? 2 : 1);
  const own = thrown && handRng(percentHand(partThrows(thrown, at), expression), ctx.rng);
  const fallen = rollDice(expression, own ?? ctx.rng);
  const roll = markField(own ? byHand(fallen) : fallen, skill);
  const level = duelLevel(a.system, roll.total, target);
  const defense = dive ?? rollDefense(ctx, a, choice, o.throws);
  const { need, reasons } = a.situation;
  const winner = duelWinner(
    a.system,
    { level: meetsNeed(level, need) ? level : 0, total: roll.total },
    defense?.roll ? { level: defense.level, total: defense.roll.total } : null,
    choice,
  );
  const hit = damageOf(a, winner, level, defense, counterWith, {
    attacker: partRng(thrown, at + 1, ctx.rng),
    defender: partRng(guard, 1, ctx.rng),
  });
  const counter = winner === 'defender' && a.maneuver !== 'escape';
  const crit = !!hit?.extreme || (winner === 'attacker' && level === 4 && !a.maneuver);
  const armorOf = (sheet: Character | undefined, bullets = 1) => {
    const armor = sheet ? percentArmor(sheet) * bullets : 0;
    return armor ? { armor } : {};
  };
  const targetSheet = fighter(ctx, a.target.id)?.sheet;
  const targets: AttackTarget[] = [
    {
      ...targetEntry(a, a.target, winner === 'attacker' ? (crit ? 'crit' : 'hit') : 'miss'),
      // Panzerung zählt gegen jede Kugel.
      ...(winner === 'attacker' && !a.maneuver ? armorOf(targetSheet, hit?.hits) : {}),
    },
    ...(counter ? [counterEntry(a, armorOf(a.sheet))] : []),
  ];
  const all: DuelReason[] = [
    ...reasons,
    ...(outnumbered ? ['outnumbered' as const] : []),
    ...(covered ? ['dive' as const] : []),
    ...(rising ? ['shots' as const] : []),
  ];
  const done = winner === 'attacker' ? a.maneuver : undefined;
  const weapon =
    done === 'disarm' ? heldWeapon(ctx, a.target, targetSheet, place?.wields) : undefined;
  const duel: AttackDuel = {
    ...duelBase(ctx, a),
    ...(all.length ? { reasons: all } : {}),
    level,
    ...fireNote(a, i, hit?.hits),
    ...(defense && i === 0 ? { defense } : {}),
    ...(weapon ? { dropped: weapon.name } : {}),
    ...(counter ? { counter: true } : {}),
    ...(hit?.extreme ? { extreme: true } : {}),
    ...(hit?.lethality ? { lethality: hit.lethality } : {}),
  };
  if (i === 0) o.commit();
  const sent = postAttack(
    ctx,
    a,
    { targets, damage: hit?.damage ?? null, crit, duel },
    { roll, target },
  );
  if (done)
    applyManeuver(ctx, {
      maneuver: done,
      from: a.from,
      sheetId: a.sheet.id,
      target: a.target,
      targetSheet,
      weapon,
      secret: a.secret(a.target),
    });
  rolledInDuel(ctx, sent, a.sheet.id, roll, target);
  if (i === 0 && targetSheet && defense?.roll && defense.target !== null)
    rolledInDuel(ctx, sent, targetSheet.id, defense.roll, defense.target);
  return defense;
}

/** Zurückgeschlagen: Der Angreifer steht als Getroffener in der Liste (auch ohne Figur). */
function counterEntry(a: Attack, armor: { armor?: number }): AttackTarget {
  const [figure] = a.from;
  if (figure) return { ...targetEntry(a, figure, 'hit'), ...armor };
  return { tokenId: '', name: a.sheet.name, ac: null, outcome: 'hit', ...armor };
}
