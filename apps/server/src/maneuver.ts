import { auraSaveTerm } from './areas';
import { randomInt } from 'node:crypto';
import {
  MAX_GRAPPLES,
  addGrapple,
  adjacent,
  movementWalls,
  contestWon,
  crossesWall,
  exhaustedExpression,
  exhaustionLevel,
  fieldBonus,
  getTemplate,
  heightOf,
  grapplerOf,
  pushTarget,
  sizeAllows,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Scene,
  type Token,
  dodging,
  buffSaveAdvantage,
  buffSaveTerm,
  maneuverDc,
  rulesOf,
  isStaggered,
  combatantOfToken,
  type Advantage,
  saveExpression,
  saveModifier,
  type SaveAbility,
} from '@vtt/shared';
import { carryAlong, liftAlong, setCarrier, type CarryCtx } from './carry';
import { throwDice, type Hand } from './handDice';
import { withEffects } from './effects';
import { getOne, toCharacter, toScene, toToken } from './repo';
import { ActionError, type NewMessage } from './actions';
import type { FigureRef } from './audience';
import { linkedTokens } from './hplink';
import { combatantSheet, spendFor, type EconomyCtx } from './economy';
import {
  actorId,
  actorSecret,
  conditionCtx,
  onActorScene,
  ownTokens,
  skillExpression,
} from './standard';
import { setTokenCondition } from './conditions';
import { letGo } from './hitEffect';
import { feedRage } from './classFeatures';
import { visibilityContext, sceneTokens, visibleEntity } from './visibility';
import type { CombatCtx } from './combat';
import { traitEdge, type TraitEdge } from './traits';

/**
 * Packen, Stoßen, Befreien, Loslassen (D&D 5e). Packen/Stoßen ersetzen einen Angriff der
 * Angriffsaktion (Mehrfachangriff zählt), Befreien kostet die Aktion, Loslassen ist frei.
 * Wer gewinnt, entscheidet der Regelstand (Probe oder Rettungswurf); Gepackte ziehen mit, wenn der Packende sich bewegt.
 */

type ManeuverMessage = Extract<ClientMessage, { type: 'combat.maneuver' }>;

const ATHLETICS = 'athletics';
const ACROBATICS = 'acrobatics';

/** Vorteil auf einen W20 ist ungefähr so viel wert (Wahl zwischen ST und GE). */
const ADVANTAGE_WORTH = 4;

const rng = (sides: number) => randomInt(1, sides + 1);

const LOG = {
  grappleOk: ['{name} packt {target}.', 'logGrappleOk'],
  grappleFail: ['{target} entgeht dem Griff von {name}.', 'logGrappleFail'],
  proneOk: ['{name} stößt {target} um (liegend).', 'logShoveProne'],
  pushOk: ['{name} stößt {target} 1,5 m weg.', 'logShovePush'],
  pushBlocked: ['{target} kann nicht weggestoßen werden (Wand).', 'logShoveBlocked'],
  shoveFail: ['{target} hält dem Stoß von {name} stand.', 'logShoveFail'],
  escapeOk: ['{name} befreit sich aus dem Griff von {target}.', 'logEscapeOk'],
  escapeFail: ['{name} kommt nicht aus dem Griff von {target} frei.', 'logEscapeFail'],
  escapeUnknown: ['{name} versucht sich zu befreien – die SL entscheidet.', 'logEscapeUnknown'],
  release: ['{name} lässt {target} los.', 'logRelease'],
} as const;
type LogKey = keyof typeof LOG;

const ROLL_TEXT = {
  athletics: ['Athletik', 'skillAthletics'],
  acrobatics: ['Akrobatik', 'skillAcrobatics'],
  str: ['ST-Rettungswurf', 'saveStr'],
  dex: ['GE-Rettungswurf', 'saveDex'],
} as const;

function activeScene(ctx: CombatCtx): Scene {
  const sceneId = ctx.adv.activeSceneId;
  const scene = sceneId ? getOne(ctx.db, 'scenes', toScene, sceneId, ctx.adv.id) : undefined;
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  return scene;
}

function sheetOfToken(ctx: CombatCtx, t: Token): Character | undefined {
  return (
    (t.characterId && getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.adv.id)) ||
    undefined
  );
}

/** Bonus eines Fertigkeitsfelds (ohne Feld: 0). */
function skillBonus(sheet: Character | undefined, key: string): number {
  if (!sheet) return 0;
  const field = getTemplate(sheet.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  return (field && fieldBonus(field, sheet.values[key], sheet.values)) ?? 0;
}

/** Abwehr: die bessere von Athletik und Akrobatik (RAW wählt das Ziel). */
function defenseSkill(sheet: Character | undefined): 'athletics' | 'acrobatics' {
  return skillBonus(sheet, ACROBATICS) > skillBonus(sheet, ATHLETICS) ? ACROBATICS : ATHLETICS;
}

/** Ziel auf der Szene des Handelnden: sichtbar, nicht die eigene Figur, direkt daneben (SL ohne Abstand). */
function maneuverTarget(ctx: CombatCtx, scene: Scene, mine: Token[], targetId?: string): Token {
  if (!targetId) throw new ActionError('maneuverTarget');
  const advId = ctx.adv.id;
  const t = getOne(ctx.db, 'tokens', toToken, targetId, advId);
  const notFound = () => new ActionError('notFound', { what: 'token' });
  if (!t || t.sceneId !== scene.id) throw notFound();
  const vis = visibilityContext(scene.id, scene, () => sceneTokens(ctx.db, advId, scene));
  if (!visibleEntity(ctx.conn.viewer, 'token', t, vis)) throw notFound();
  if (mine.some((x) => x.id === t.id)) throw new ActionError('maneuverTarget');
  return t;
}

/** Wer an einem Wurf dieses Manövers beteiligt ist. */
interface Roller {
  name: string;
  ref: FigureRef;
  sheet: Character | undefined;
}

type RollTextKey = keyof typeof ROLL_TEXT;

/** Einen Wurf ins Protokoll schreiben; liefert das Ergebnis. */
function postRoll(
  ctx: CombatCtx,
  who: Roller,
  label: RollTextKey,
  expression: string,
  secret: boolean,
  /** Im Namen der SL: Der Handelnde sähe seinen eigenen verdeckten Wurf sonst doch. */
  asGm = false,
  hand?: Hand,
  edge?: TraitEdge,
): number {
  const thrown = throwDice(hand, expression, rng, who.name);
  const r = edge ? edge.note(thrown) : thrown;
  const [text, key] = ROLL_TEXT[label];
  ctx.post(
    {
      kind: 'roll',
      text,
      i18n: { key, params: {} },
      roll: r,
      hidden: secret,
      characterName: who.name,
      who: { speaker: who.ref },
      target: null,
    },
    asGm,
  );
  return r.total;
}

const figureId = (ref: FigureRef): string | null => {
  if (typeof ref === 'string') return ref;
  return ref && typeof ref === 'object' ? (ref.tokenId ?? ref.characterId) : null;
};

/** Fertigkeitsprobe samt Erschöpfung. */
const skillCheck = (
  ctx: CombatCtx,
  who: Roller,
  skill: 'athletics' | 'acrobatics',
  secret: boolean,
  /** Wer handelt, darf echte Würfel eintragen; die Gegenseite wirft der Server. */
  hand?: Hand,
): number => {
  const edge = traitEdge({ db: ctx.db, advId: ctx.adv.id }, figureId(who.ref), {
    kind: 'check',
    field: skill,
  });
  const expression = exhaustedExpression(
    ctx.adv.edition,
    skillExpression(who.sheet, skill),
    exhaustionLevel(who.sheet?.values),
    'check',
  );
  return postRoll(ctx, who, skill, edge.apply(expression), secret, false, hand, edge);
};

/** Vergleichende Probe (2014): Athletik des Angreifers gegen die bessere Abwehr. */
function contest(ctx: CombatCtx, att: Roller, def: Roller, secret: boolean): boolean {
  const a = skillCheck(ctx, att, ATHLETICS, secret, ctx.hand);
  return contestWon(a, skillCheck(ctx, def, defenseSkill(def.sheet), secret));
}

/**
 * Rettungswurf des Ziels (2024), Stärke oder Geschicklichkeit: das bessere von beiden. Wie bei
 * Zaubern sehen Spieler von NSC nur den Ausgang; der Bonus verriete Werte und verdeckte Auren.
 */
function resists(
  ctx: CombatCtx,
  def: Roller,
  target: Token,
  dc: number,
  secret: boolean,
  /** Stoßen: Trittsichere fallen nicht so leicht. */
  prone: boolean,
): boolean {
  const sheet = def.sheet ?? null;
  const dodge = dodging(ctx.adv.combat, target);
  const own = { db: ctx.db, advId: ctx.adv.id };
  const traits = (a: SaveAbility) =>
    traitEdge(own, target.id, {
      kind: 'save',
      ability: a,
      ...(prone ? { condition: 'prone' as const } : {}),
    });
  const helped = (a: SaveAbility) =>
    traits(a).sources.some((s) => s.effect === 'advantage') || buffSaveAdvantage(target.buffs, a);
  const edge = (a: SaveAbility) => ((a === 'dex' && dodge) || helped(a) ? ADVANTAGE_WORTH : 0);
  const worth = (a: SaveAbility) => saveModifier(sheet, a) + edge(a);
  const ability: SaveAbility = worth('dex') > worth('str') ? 'dex' : 'str';
  const trait = traits(ability);
  // Taumelhieb; die Marke verbraucht `combat.maneuver`.
  const staggered =
    isStaggered(combatantOfToken(ctx.adv.combat, target)) ||
    trait.sources.some((s) => s.effect === 'disadvantage');
  const mode: Advantage =
    !!edge(ability) === staggered ? 'normal' : staggered ? 'disadvantage' : 'advantage';
  const expression = withEffects(
    own,
    target.id,
    'save',
    saveExpression(ctx.adv.edition, sheet, ability, mode) +
      buffSaveTerm(target.buffs, ability) +
      auraSaveTerm(own, target.id),
  );
  const npc = !target.ownerPlayerId && !sheet?.ownerPlayerId;
  const lucky = trait.lucky(expression);
  return postRoll(ctx, def, ability, lucky, secret || npc, npc, undefined, trait) >= dc;
}

/** Gelingt das Packen oder Stoßen nach dem Regelstand des Abenteuers? */
function overpowers(
  ctx: CombatCtx,
  att: Roller,
  def: Roller,
  target: Token,
  secret: boolean,
  prone: boolean,
): boolean {
  return rulesOf(ctx.adv.edition).maneuver === 'save'
    ? !resists(ctx, def, target, maneuverDc(att.sheet), secret, prone)
    : contest(ctx, att, def, secret);
}

/**
 * Gelingt das Befreien? 2014 vergleichende Probe, 2024 Probe gegen den SG des Griffs. Griffe von
 * Monstern nennen ihren SG selbst (`dc`), in beiden Regelständen.
 */
function breaksFree(
  ctx: CombatCtx,
  held: Roller,
  holder: Roller,
  secret: boolean,
  dc?: number,
): boolean {
  const own = skillCheck(ctx, held, defenseSkill(held.sheet), secret, ctx.hand);
  if (dc !== undefined) return own >= dc;
  return rulesOf(ctx.adv.edition).maneuver === 'save'
    ? own >= maneuverDc(holder.sheet)
    : contestWon(own, skillCheck(ctx, holder, ATHLETICS, secret));
}

function log(
  ctx: CombatCtx,
  key: LogKey,
  params: { name: string; target: string },
  secret: boolean,
  who: NonNullable<NewMessage['who']>,
): void {
  const [text, i18n] = LOG[key];
  ctx.post(
    {
      kind: 'system',
      text: text.replace(/\{(\w+)\}/g, (_m, k: 'name' | 'target') => params[k]),
      i18n: { key: i18n, params },
      roll: null,
      hidden: secret,
      who,
      characterName: null,
      target: null,
    },
    true,
  );
}

/** Geheim, wenn Teilnehmer oder Ziel verdeckt sind. */
function secrecy(ctx: CombatCtx, cur: Combatant, target: Token | undefined): boolean {
  const advId = ctx.adv.id;
  return (
    actorSecret(ctx, cur) ||
    (!!target && ctx.rooms.combatantSecret(advId, { hidden: false, tokenId: target.id }))
  );
}

function moveToken(ctx: CombatCtx, t: Token, to: { x: number; y: number }): void {
  const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.adv.id);
  const { carrier: _off, ...free } = t;
  // Vom Reittier gestoßen: sitzt danach nicht mehr darauf.
  ctx.db
    .prepare('UPDATE tokens SET x = ?, y = ?, carrier = NULL WHERE id = ?')
    .run(to.x, to.y, t.id);
  ctx.rooms.broadcastEntity(ctx.adv.id, 'token', { ...free, ...to });
  if (scene) carryAlong({ ...ctx, advId: ctx.adv.id }, t, to, scene);
}

/** Gepackte Figur des Teilnehmers, auf welcher Szene auch immer (Befreien ohne Ziel). */
function grappledToken(ctx: CombatCtx, combat: Combat, c: Combatant): string | undefined {
  const linked = c.characterId ? linkedTokens(ctx.db, ctx.adv.id, c.characterId) : [];
  const ids = [...(c.tokenId ? [c.tokenId] : []), ...linked.map((t) => t.id)];
  return ids.find((id) => grapplerOf(combat, id));
}

/** Weggestoßene Figur und wo sie vorher stand. */
export interface Push {
  sceneId: string;
  tokenId: string;
  from: { x: number; y: number };
}

/**
 * Manöver ausführen; liefert den neuen Kampfstand (Aufrufer speichert). `onPush` meldet eine
 * versetzte Figur: Fallen, Gruben und Kanten wertet der Aufrufer nach dem Speichern aus.
 */
export function maneuver(
  base: CombatCtx,
  combat: Combat,
  cur: Combatant,
  msg: ManeuverMessage,
  onPush: (push: Push) => void,
): Combat {
  // Alle Zeilen dieses Manövers gehören auf die Szene des Handelnden.
  const near = msg.maneuver === 'escape' ? grappledToken(base, combat, cur) : msg.targetId;
  const here = onActorScene(base, cur, near);
  const about = actorId(here, cur);
  const ctx: CombatCtx = { ...here, post: (m, asGm) => base.post({ about, ...m }, asGm) };
  const isGm = ctx.conn.viewer.role === 'gm';
  const ectx: EconomyCtx = { db: ctx.db, advId: ctx.adv.id, combat, isGm };
  const sheet = combatantSheet(ectx, cur);
  const scene = activeScene(ctx);
  const mine = ownTokens(ctx, cur);
  const self = mine[0];
  if (msg.maneuver === 'escape') return escape(ctx, ectx, cur, sheet, mine);
  const target = maneuverTarget(ctx, scene, mine, msg.targetId);
  const params = { name: cur.name, target: target.name };
  const who = { name: cur, target: target.id };
  const secret = secrecy(ctx, cur, target);
  if (msg.maneuver === 'release') {
    if (!cur.grapples?.includes(target.id)) throw new ActionError('notGrappling');
    log(ctx, 'release', params, secret, who);
    return letGo(conditionCtx(ctx), combat, target.id);
  }
  if (!self) throw new ActionError('notFound', { what: 'token' });
  if (!isGm && !adjacent(self, target, scene.gridSize))
    throw new ActionError('maneuverTooFar', { name: cur.name });
  if (!sizeAllows(self.size, target.size)) throw new ActionError('maneuverTooLarge');
  // Ohne Karte gibt es kein Feld daneben: vor dem Würfeln ablehnen, die Aktion bleibt.
  if (scene.zones && msg.maneuver === 'shove' && msg.mode === 'push')
    throw new ActionError('needsMap');
  if (msg.maneuver === 'grapple' && (cur.grapples?.length ?? 0) >= MAX_GRAPPLES)
    throw new ActionError('forbidden');
  const spent = spendFor(ectx, cur, 'attack', sheet) ?? combat;
  const won = overpowers(
    ctx,
    { name: cur.name, ref: cur, sheet },
    { name: target.name, ref: target.id, sheet: sheetOfToken(ctx, target) },
    target,
    secret,
    msg.maneuver === 'shove' && msg.mode !== 'push',
  );
  // 2024 verlängert ein erzwungener Rettungswurf den Kampfrausch.
  if (rulesOf(ctx.adv.edition).maneuver === 'save') feedRage(conditionCtx(ctx), cur.characterId);
  if (msg.maneuver === 'grapple') {
    log(ctx, won ? 'grappleOk' : 'grappleFail', params, secret, who);
    if (!won) return spent;
    const freed = letGo(conditionCtx(ctx), spent, target.id);
    setTokenCondition(conditionCtx(ctx), target.id, 'grappled', true);
    return addGrapple(freed, cur.id, target.id);
  }
  if (!won) {
    log(ctx, 'shoveFail', params, secret, who);
    return spent;
  }
  if (msg.mode !== 'push') {
    setTokenCondition(conditionCtx(ctx), target.id, 'prone', true);
    log(ctx, 'proneOk', params, secret, who);
    return spent;
  }
  const to = pushTarget(self, target, scene.gridSize);
  const walls = movementWalls(scene.walls, scene.doors);
  if (crossesWall(target.x, target.y, to.x, to.y, walls, heightOf(target))) {
    log(ctx, 'pushBlocked', params, secret, who);
    return spent;
  }
  moveToken(ctx, target, to);
  onPush({ sceneId: scene.id, tokenId: target.id, from: { x: target.x, y: target.y } });
  log(ctx, 'pushOk', params, secret, who);
  // Wer nicht mehr daneben steht, ist frei.
  const holder = grapplerOf(spent, target.id);
  const holderTokens = holder ? ownTokens(ctx, holder) : [];
  if (holder && !holderTokens.some((h) => adjacent(h, { ...target, ...to }, scene.gridSize))) {
    return letGo(conditionCtx(ctx), spent, target.id);
  }
  return spent;
}

/** Befreien (Aktion): Athletik/Akrobatik gegen den Packenden. */
function escape(
  ctx: CombatCtx,
  ectx: EconomyCtx,
  cur: Combatant,
  sheet: Character | undefined,
  mine: Token[],
): Combat {
  const held = mine.find((t) => grapplerOf(ectx.combat, t.id));
  const own = mine[0];
  if (!own?.conditions.includes('grappled') && !held) throw new ActionError('notGrappled');
  const holder = held && grapplerOf(ectx.combat, held.id);
  const spent = spendFor(ectx, cur, 'action', sheet) ?? ectx.combat;
  const secret = secrecy(ctx, cur, undefined) || (!!holder && secrecy(ctx, holder, undefined));
  if (!held || !holder) {
    const self: Roller = { name: cur.name, ref: cur, sheet };
    skillCheck(ctx, self, defenseSkill(sheet), secret, ctx.hand);
    log(ctx, 'escapeUnknown', { name: cur.name, target: '' }, secret, { name: cur });
    return spent;
  }
  const params = { name: cur.name, target: holder.name };
  const who = { name: cur, target: holder };
  const won = breaksFree(
    ctx,
    { name: cur.name, ref: cur, sheet },
    { name: holder.name, ref: holder, sheet: combatantSheet(ectx, holder) },
    secret,
    holder.holds?.[held.id]?.dc,
  );
  log(ctx, won ? 'escapeOk' : 'escapeFail', params, secret, who);
  if (!won) return spent;
  return letGo(conditionCtx(ctx), spent, held.id);
}

/** Teilnehmer dieser Figur, wenn er jemanden gepackt hält. */
const holderFor = (combat: Combat, t: Token): Combatant | undefined =>
  combat.combatants.find(
    (c) =>
      c.grapples?.length &&
      (c.tokenId === t.id || (t.characterId !== null && c.characterId === t.characterId)),
  );

type DragCtx = Pick<CombatCtx, 'db' | 'rooms' | 'adv'>;

/** Figur und alle auf ihr sind gezogen: Wen einer von ihnen gepackt hält, der zieht mit. */
export function dragAlong(
  ctx: DragCtx,
  combat: Combat,
  before: readonly Token[],
  scene: Scene,
): Combat {
  // Gepackte, die selbst mit aufsitzen (oder tragen), sind schon mitgekommen.
  const aboard = new Set(before.map((t) => t.id));
  return before.reduce((next, t) => {
    const now = getOne(ctx.db, 'tokens', toToken, t.id, ctx.adv.id);
    return now ? dragGrappled(ctx, next, t, now, scene, aboard) : next;
  }, combat);
}

/** Figuren, die einer von `holders` gepackt hält (gleiche Szene, nicht selbst dabei). */
export function heldBy(
  ctx: { db: CombatCtx['db']; advId: string },
  combat: Combat,
  holders: readonly Token[],
): Token[] {
  const ids = holders.flatMap((h) => holderFor(combat, h)?.grapples ?? []);
  return [...new Set(ids)]
    .filter((id) => !holders.some((h) => h.id === id))
    .map((id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId))
    .filter(
      (t): t is Token =>
        !!t && t.sceneId === holders[0]?.sceneId && t.conditions.includes('grappled'),
    );
}

/** Packende steigen oder sinken um `by` Felder: Gepackte ebenso, aber nicht unter den Boden. */
export function liftGrappled(
  ctx: CarryCtx,
  combat: Combat,
  holders: readonly Token[],
  by: number,
): { before: Token; after: Token }[] {
  return heldBy(ctx, combat, holders).map((t) => {
    const elevation = Math.max(Math.min(0, heightOf(t)), heightOf(t) + by);
    // Vom Reittier gehoben: sitzt danach nicht mehr darauf.
    if (t.carrier) setCarrier(ctx, t.id, null);
    ctx.db.prepare('UPDATE tokens SET elevation = ? WHERE id = ?').run(elevation, t.id);
    const { carrier: _off, ...free } = t;
    const after = { ...free, elevation };
    ctx.rooms.broadcastEntity(ctx.advId, 'token', after);
    liftAlong(ctx, after, elevation - heightOf(t));
    return { before: t, after };
  });
}

/**
 * Packender bewegt sich: Gepackte ziehen um dieselbe Strecke mit (Wand: Griff löst sich).
 * Liefert den Kampfstand ohne gelöste Griffe.
 */
export function dragGrappled(
  ctx: Pick<CombatCtx, 'db' | 'rooms' | 'adv'> & { post?: CombatCtx['post'] },
  combat: Combat,
  mover: Token,
  to: { x: number; y: number },
  scene: Scene,
  aboard: ReadonlySet<string> = new Set(),
): Combat {
  const holder = holderFor(combat, mover);
  if (!holder?.grapples) return combat;
  const dx = to.x - mover.x;
  const dy = to.y - mover.y;
  if (dx === 0 && dy === 0) return combat;
  const walls = movementWalls(scene.walls, scene.doors);
  const quiet = { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, post: () => undefined };
  let next = combat;
  for (const id of holder.grapples) {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.adv.id);
    // Von Hand gelöst oder woanders: Griff vergessen.
    if (!t || t.sceneId !== scene.id || !t.conditions.includes('grappled')) {
      next = letGo(quiet, next, id);
      continue;
    }
    // Sitzt der Gepackte auf dem Packenden (Schulter), zieht er schon als Getragener mit.
    if (t.carrier === mover.id || aboard.has(t.id)) continue;
    const dest = { x: t.x + dx, y: t.y + dy };
    if (crossesWall(t.x, t.y, dest.x, dest.y, walls, heightOf(t))) {
      if (!adjacent({ ...mover, ...to }, t, scene.gridSize)) {
        next = letGo(quiet, next, id);
      }
      continue;
    }
    // Vom Reittier gezerrt: sitzt danach nicht mehr darauf.
    const { carrier: _off, ...free } = t;
    ctx.db
      .prepare('UPDATE tokens SET x = ?, y = ?, carrier = NULL WHERE id = ?')
      .run(dest.x, dest.y, t.id);
    ctx.rooms.broadcastEntity(ctx.adv.id, 'token', { ...free, ...dest });
    carryAlong({ db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id }, t, dest, scene);
  }
  return next;
}

/** Kampfende: alle Griffe lösen (Zustand „gepackt“ fällt weg). */
export function releaseAll(ctx: CombatCtx, combat: Combat): void {
  for (const c of combat.combatants)
    for (const id of c.grapples ?? []) letGo(conditionCtx(ctx), combat, id);
}
