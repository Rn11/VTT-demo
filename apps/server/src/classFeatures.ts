import {
  CURE_COST,
  RAGE_FED_KEY,
  RAGE_KEY,
  RECKLESS_LEVEL,
  SMITE_LEVEL,
  SURGE_LEVEL,
  adjacent,
  canLayOn,
  classLevel,
  combatTurnKey,
  clearedRage,
  computeAc,
  armorOf,
  damagedTargets,
  effectiveHpMax,
  fieldNumber,
  featureUses,
  freeSlots,
  isUnholy,
  layPool,
  rageRounds,
  rageEnds,
  raging,
  slotKey,
  smiteDice,
  SMITE_FREE_KEY,
  armedBrutals,
  brutalEffects,
  brutalMax,
  freeSmite,
  rulesOf,
  type BrutalEffect,
  spellByLabel,
  spendFeature,
  type ActionCost,
  type AttackExtra,
  type AttackResult,
  type Character,
  type ClientMessage,
  type CunningStrike,
  type Combat,
  type ItemUse,
  type Message,
  type Rng,
  type Token,
  type Edition,
} from '@vtt/shared';
import { ActionError } from './actions';
import { damageExpression, onTurn } from './attack';
import { throwDice, throwExtra, type Hand } from './handDice';
import { endConcentration } from './concentration';
import { setSheetCondition, setTokenCondition, type ConditionCtx } from './conditions';
import { defenseField } from './damage';
import type { CasterCtx } from './casterFeatures';
import { applyCunning, cunningDice } from './cunningStrike';
import { markSlotTurn } from './slotTurn';
import { speakerCombatant } from './economy';
import { linkedTokens } from './hplink';
import { writeSheet as write } from './bardic';
import { getOne, toCharacter, toMessage, toScene, toToken, editionOf } from './repo';
import { fixedDamage } from './appliedDamage';
import { lapseOffers } from './reroll';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';
import { owns } from './standIn';

/**
 * Klassenmerkmale im Kampf (Regeln: shared/class-features.ts): Kampfrausch samt Ende, Tollkühner
 * Angriff, Durchatmen,
 * Tatendrang, Handauflegen sowie Hinterhältiger Angriff und Niederstrecken am Treffer.
 */

export interface FeatureCtx extends ConditionCtx {
  viewer: Viewer;
  combat: Combat;
  commitCombat: (next: Combat) => void;
  /** Augen vom Tisch (echte Würfel). */
  hand?: Hand | undefined;
  /** Kampfstand nach schon gebuchten Kosten. */
  currentCombat: () => Combat;
  /** Kosten prüfen (wirft, wenn verbraucht); das Ergebnis bucht sie ab. */
  plan: (as: string, cost: ActionCost) => () => void;
  /** TP heilen, mit Protokoll und Folgen (wach werden). */
  heal: (c: Character | null, token: Token | null, amount: number) => void;
  activeSceneId: string | null;
  rng: Rng;
}

export const UNABLE = ['unconscious', 'paralyzed', 'stunned', 'petrified', 'incapacitated', 'dead'];

const sheetOf = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, id: string | null): Character | null => {
  if (!id) return null;
  const sheetId = getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.characterId ?? id;
  return getOne(ctx.db, 'characters', toCharacter, sheetId, ctx.advId) ?? null;
};

export function say(
  ctx: ConditionCtx,
  c: Character,
  text: string,
  key: string,
  params: Record<string, string | number>,
  about: string[] = [c.id],
  target?: string,
): void {
  ctx.post({
    kind: 'system',
    text,
    i18n: { key, params },
    roll: null,
    hidden: c.ownerPlayerId === null,
    about,
    who: { name: c.id, ...(target ? { target } : {}) },
    characterName: null,
    target: null,
  });
}

// ---- Kampfrausch ----

function startRage(ctx: FeatureCtx, c: Character): void {
  if (classLevel(c, 'barbarian') <= 0) throw new ActionError('featureMissing');
  if (raging(c)) throw new ActionError('rageActive', { name: c.name });
  const worn = computeAc(c).armor;
  const heavy = c.items.some(
    (it) => it.equipped && it.name === worn?.name && armorOf(it)?.category === 'heavy',
  );
  if (heavy) throw new ActionError('rageArmor');
  if (featureUses(c, 'rage') === 0) throw new ActionError('noUses');
  const pay = ctx.plan(c.id, 'bonus');
  // Der erste Zug zählt immer als genährt: Wer zuerst rast und dann nicht trifft, behält ihn.
  write(ctx, c, {
    items: spendFeature(c.items, 'rage'),
    values: { ...c.values, [RAGE_KEY]: rulesOf(editionOf(ctx)).rage.rounds, [RAGE_FED_KEY]: true },
  });
  pay();
  say(ctx, c, `${c.name} verfällt in Kampfrausch.`, 'logRage', { name: c.name });
  // Im Kampfrausch hält niemand einen Zauber.
  if (c.conditions.includes('concentrating')) endConcentration(ctx, c.id, 'replaced');
  // Auch keine eben verlorene Konzentration mehr retten.
  lapseOffers(ctx, ['focus'], c.id);
}

/** 2024: Bonusaktion verlängert den Kampfrausch bis zum nächsten Zugende. */
function holdRage(ctx: FeatureCtx, c: Character): void {
  if (!rulesOf(editionOf(ctx)).rage.hold || !raging(c)) throw new ActionError('featureMissing');
  const pay = ctx.plan(c.id, 'bonus');
  feedRage(ctx, c.id);
  pay();
  say(ctx, c, `${c.name} hält den Kampfrausch aufrecht.`, 'logRageHold', { name: c.name });
}

/** Aktionen, die immer ein Zauber sind; die übrigen erkennt der Name im Bogen oder der Platz. */
const SPELL_ACTIONS: ReadonlySet<ClientMessage['type']> = new Set([
  'spell.buff',
  'spell.light',
  'spell.use',
  'scroll.read',
]);

/** Wirkt diese Aktion einen Zauber? Schaden (⚔) eines schon gewirkten Zaubers zählt nicht. */
function castsSpell(c: Character, msg: ClientMessage): boolean {
  if (SPELL_ACTIONS.has(msg.type)) return true;
  const { use, label } = msg as { use?: ItemUse; label?: string };
  if (use?.slot || use?.spell) return true;
  const damage = msg.type === 'dice.roll' && !!label?.endsWith(' ⚔');
  return !damage && spellByLabel(c, label) !== null;
}

/** Im Kampfrausch zaubert niemand, auch nicht aus Gegenständen. */
export function requireCalm(c: Character | null, msg: ClientMessage): void {
  if (c && raging(c) && castsSpell(c, msg)) throw new ActionError('rageSpell', { name: c.name });
}

// ---- Tollkühner Angriff ----

/** Vorteil auf Nahkampfangriffe mit Stärke in diesem Zug, dafür Vorteil gegen einen selbst. */
function goReckless(ctx: FeatureCtx, c: Character): void {
  if (classLevel(c, 'barbarian') < RECKLESS_LEVEL) throw new ActionError('featureMissing');
  const { combat } = ctx;
  const isGm = ctx.viewer.role === 'gm';
  const self = combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  if (!self || self.surprised || !onTurn(ctx, combat, c.id)) throw new ActionError('featureTurn');
  if (self.reckless || (self.action === 'attack' && !isGm)) throw new ActionError('recklessLate');
  ctx.commitCombat({
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === self.id ? { ...x, reckless: true } : x)),
  });
  say(ctx, c, `${c.name} greift tollkühn an.`, 'logReckless', { name: c.name });
}

/**
 * Brutaler Hieb (2024) ansagen: Der nächste Angriff mit Stärke verzichtet auf den Vorteil. Noch
 * einmal nimmt die Wahl zurück; ab Stufe 17 gelten zwei, die älteste weicht.
 */
function armBrutal(ctx: FeatureCtx, c: Character, effect: BrutalEffect): void {
  if (!brutalEffects(editionOf(ctx), c).includes(effect)) throw new ActionError('featureMissing');
  const { combat } = ctx;
  const isGm = ctx.viewer.role === 'gm';
  const self = combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  if (!self?.reckless || self.brutal === 'used' || !onTurn(ctx, combat, c.id))
    throw new ActionError('brutalLate');
  const armed = armedBrutals(self);
  const brutal = armed.includes(effect)
    ? armed.filter((x) => x !== effect)
    : [...armed, effect].slice(-brutalMax(c));
  ctx.commitCombat({
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === self.id ? { ...x, brutal } : x)),
  });
}

export function endRage(ctx: ConditionCtx, c: Character): void {
  if (!raging(c)) return;
  write(ctx, c, { values: { ...c.values, ...clearedRage } });
  say(ctx, c, `Der Kampfrausch von ${c.name} endet.`, 'logRageEnd', { name: c.name });
}

/** Angegriffen oder verletzt: Der Kampfrausch hält bis zum nächsten Zugende. */
export function feedRage(ctx: ConditionCtx, id: string | null | undefined): void {
  const c = id ? sheetOf(ctx, id) : null;
  if (c && raging(c) && c.values[RAGE_FED_KEY] !== true)
    write(ctx, c, { values: { ...c.values, [RAGE_FED_KEY]: true } });
}

/** Angriff ausgeführt; 2024 verlängert nur ein Angriff im eigenen Zug. */
export function feedRageByAttack(
  ctx: ConditionCtx,
  combat: Combat,
  id: string | null | undefined,
): void {
  const sheetId = id ? sheetOf(ctx, id)?.id : undefined;
  const away = !!sheetId && combat.active && !onTurn(ctx, combat, sheetId);
  if (away && !rulesOf(editionOf(ctx)).rage.fedByDamage) return;
  feedRage(ctx, sheetId);
}

/** Nach einer TP-Änderung: Schaden nährt den Kampfrausch, 0 TP beendet ihn. */
export function rageAfterHp(ctx: ConditionCtx, charId: string, damage: number): void {
  const c = sheetOf(ctx, charId);
  if (!c || !raging(c)) return;
  if ((fieldNumber(c.values['hp']) ?? 1) <= 0) endRage(ctx, c);
  else if (damage > 0 && rulesOf(editionOf(ctx)).rage.fedByDamage) feedRage(ctx, charId);
}

/** Ende des eigenen Zugs: ohne Angriff und Schaden (oder bewusstlos) ist der Kampfrausch vorbei. */
export function rageTurnEnd(ctx: ConditionCtx, id: string | null): void {
  const c = sheetOf(ctx, id);
  if (!c || !raging(c)) return;
  if (rageEnds(editionOf(ctx), c)) endRage(ctx, c);
  else write(ctx, c, { values: { ...c.values, [RAGE_FED_KEY]: false } });
}

function ageRage(ctx: ConditionCtx, c: Character, rounds: number): void {
  const left = rageRounds(c.values) - rounds;
  if (left <= 0) endRage(ctx, c);
  else write(ctx, c, { values: { ...c.values, [RAGE_KEY]: left } });
}

/** Beginn des eigenen Zugs: eine Runde weniger. */
export function rageTurnStart(ctx: ConditionCtx, id: string | null): void {
  const c = sheetOf(ctx, id);
  if (c && raging(c)) ageRage(ctx, c, 1);
}

/** Spielzeit vergeht (Runden); ohne Angabe endet jeder Kampfrausch (Kampfende). */
export function elapseRage(ctx: ConditionCtx, rounds = Infinity): void {
  if (rounds <= 0) return;
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND data LIKE ?')
    .all(ctx.advId, `%"${RAGE_KEY}"%`) as Record<string, unknown>[];
  for (const c of rows.map(toCharacter)) if (raging(c)) ageRage(ctx, c, rounds);
}

// ---- Durchatmen, Tatendrang ----

function secondWind(ctx: FeatureCtx, c: Character): void {
  const level = classLevel(c, 'fighter');
  if (level <= 0) throw new ActionError('featureMissing');
  if (featureUses(c, 'secondWind') === 0) throw new ActionError('noUses');
  const max = effectiveHpMax(editionOf(ctx), c.values);
  if (max !== null && max > 0 && (fieldNumber(c.values['hp']) ?? 0) >= max)
    throw new ActionError('hpFull');
  const pay = ctx.plan(c.id, 'bonus');
  // Nach den Augen fragen, bevor etwas gebucht ist.
  const roll = throwDice(ctx.hand, `1d10+${level}`, ctx.rng, c.name);
  const next = write(ctx, c, { items: spendFeature(c.items, 'secondWind') });
  pay();
  ctx.post({
    kind: 'roll',
    text: 'Durchatmen',
    i18n: { key: 'secondWindRoll', params: {} },
    roll,
    hidden: c.ownerPlayerId === null,
    about: c.id,
    characterName: c.name,
    who: { speaker: c.id },
    target: null,
  });
  ctx.heal(next, null, roll.total);
}

function actionSurge(ctx: FeatureCtx, c: Character): void {
  if (classLevel(c, 'fighter') < SURGE_LEVEL) throw new ActionError('featureMissing');
  const { combat } = ctx;
  const self = combat.active
    ? speakerCombatant({ ...ctx, isGm: ctx.viewer.role === 'gm' }, c.id)
    : undefined;
  if (!self || self.surprised || !onTurn(ctx, combat, c.id)) throw new ActionError('featureTurn');
  if (self.surge || featureUses(c, 'actionSurge') === 0) throw new ActionError('noUses');
  write(ctx, c, { items: spendFeature(c.items, 'actionSurge') });
  ctx.commitCombat({
    ...combat,
    combatants: combat.combatants.map((x) =>
      x.id === self.id ? { ...x, surge: 'ready' as const } : x,
    ),
  });
  say(ctx, c, `${c.name} nutzt Tatendrang: noch eine Aktion.`, 'logSurge', { name: c.name });
}

// ---- Handauflegen ----

function visibleToken(ctx: FeatureCtx, id: string): Token {
  const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  const vis = visibilityContext(ctx.activeSceneId, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  if (!t || !visibleEntity(ctx.viewer, 'token', t, vis))
    throw new ActionError('notFound', { what: 'token' });
  return t;
}

/** Berühren: auf derselben Karte direkt daneben; ohne eigene Figur entscheidet der Tisch. */
function requireTouch(ctx: FeatureCtx, c: Character, t: Token): void {
  const mine = linkedTokens(ctx.db, ctx.advId, c.id);
  if (ctx.viewer.role === 'gm' || !mine.length) return;
  const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  if (!scene || !mine.some((x) => x.sceneId === t.sceneId && adjacent(x, t, scene.gridSize)))
    throw new ActionError('layTooFar');
}

/** Fehlende TP einer Spielerfigur; null = unbekannt oder Sache der SL. */
function missingHp(edition: Edition, sheet: Character | null): number | null {
  const max = sheet?.ownerPlayerId ? effectiveHpMax(edition, sheet.values) : null;
  return max === null || max <= 0
    ? null
    : Math.max(0, max - (fieldNumber(sheet!.values['hp']) ?? 0));
}

function layOnHands(
  ctx: FeatureCtx,
  c: Character,
  msg: Extract<ClientMessage, { type: 'feature.use' }>,
): void {
  const cure = msg.feature === 'cure';
  if (classLevel(c, 'paladin') <= 0) throw new ActionError('featureMissing');
  const picked = msg.targetId ? visibleToken(ctx, msg.targetId) : null;
  const self = !picked || picked.characterId === c.id;
  const token = self ? null : picked;
  const sheet = self ? c : sheetOf(ctx, token!.characterId);
  if (token) requireTouch(ctx, c, token);
  const conditions = [...(sheet?.conditions ?? []), ...(token?.conditions ?? [])];
  const noHp = !sheet && token?.hp === null && token.hpMax === null;
  const immune = !canLayOn(sheet);
  // Art eines SL-Bogens ist geheim: Der Versuch kostet und bleibt ohne Wirkung.
  const secret = immune && ctx.viewer.role !== 'gm' && !sheet?.ownerPlayerId;
  if ((immune && !secret) || conditions.includes('dead') || (!cure && noHp))
    throw new ActionError('layTarget');
  const missing = cure ? null : missingHp(editionOf(ctx), sheet);
  if (missing === 0) throw new ActionError('hpFull');
  const wanted = cure ? CURE_COST : (msg.amount ?? 1);
  const left = layPool(c);
  const amount = Math.min(wanted, missing ?? wanted);
  if (amount > left) throw new ActionError(left ? 'layPool' : 'noUses', { left });
  const pay = ctx.plan(c.id, rulesOf(editionOf(ctx)).layOnHands);
  const paid = write(ctx, c, { items: spendFeature(c.items, 'layOnHands', amount) });
  pay();
  const name = token?.name ?? c.name;
  const about = [c.id, ...(token ? [token.id] : [])];
  if (immune) {
    const text = `${c.name} legt ${name} die Hände auf: keine Wirkung.`;
    say(ctx, c, text, 'logLayNone', { from: c.name, name }, about, token?.id);
    return;
  }
  if (cure) {
    if (sheet) setSheetCondition(ctx, sheet.id, 'poisoned', false);
    else if (token) setTokenCondition(ctx, token.id, 'poisoned', false);
    const text = `${c.name} legt ${name} die Hände auf: Gift und Krankheit weichen.`;
    say(ctx, c, text, 'logLayCure', { from: c.name, name }, about, token?.id);
    return;
  }
  const text = `${c.name} legt ${name} die Hände auf: ${amount} TP.`;
  say(ctx, c, text, 'logLay', { from: c.name, name, n: amount }, about, token?.id);
  ctx.heal(self ? paid : sheet, token, amount);
}

export function useFeature(
  ctx: FeatureCtx,
  msg: Extract<ClientMessage, { type: 'feature.use' }>,
): void {
  const c = getOne(ctx.db, 'characters', toCharacter, msg.as, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  if (c.form && msg.feature !== 'rageEnd') throw new ActionError('formActive');
  if (msg.feature === 'rageEnd') return endRage(ctx, c);
  if (c.conditions.some((x) => UNABLE.includes(x))) throw new ActionError('forbidden');
  // Aktion und Bonusaktion gibt es nur im eigenen Zug; außerhalb des Kampfs zählt niemand.
  const { combat } = ctx;
  if (ctx.viewer.role !== 'gm' && combat.active && !onTurn(ctx, combat, c.id))
    throw new ActionError('featureTurn');
  switch (msg.feature) {
    case 'rage':
      return startRage(ctx, c);
    case 'rageHold':
      return holdRage(ctx, c);
    case 'reckless':
      return goReckless(ctx, c);
    case 'brutalForceful':
      return armBrutal(ctx, c, 'forceful');
    case 'brutalHamstring':
      return armBrutal(ctx, c, 'hamstring');
    case 'brutalStaggering':
      return armBrutal(ctx, c, 'staggering');
    case 'brutalSundering':
      return armBrutal(ctx, c, 'sundering');
    case 'secondWind':
      return secondWind(ctx, c);
    case 'actionSurge':
      return actionSurge(ctx, c);
    default:
      return layOnHands(ctx, c, msg);
  }
}

// ---- Merkmale am Treffer ----

/** Laufender Zug als Schlüssel; undefined = kein Kampf. */
export const turnKey = (combat: Combat | undefined): string | undefined =>
  combat?.active ? combatTurnKey(combat) : undefined;

export const gone = (): never => {
  throw new ActionError('featureGone');
};

export function loadStrike(
  ctx: FeatureCtx,
  messageId: string,
  /** Betäubender Schlag geht auch, wenn der Schaden schon verteilt ist. */
  afterDamage = false,
  /** Zielsuchzauber: nur am Fehlschlag statt nur am Treffer. */
  missed = false,
): { msg: Message; attack: AttackResult } {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId) as Record<string, unknown> | undefined;
  const msg = row ? toMessage(row) : null;
  if (!msg || !visibleMessage(ctx.viewer, msg))
    throw new ActionError('notFound', { what: 'message' });
  const f = msg.attack?.features;
  if (!msg.attack || !f) return gone();
  const isGm = ctx.viewer.role === 'gm';
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, f.owner)) throw new ActionError('forbidden');
  const hit = !!msg.attack.damage && damagedTargets(msg.attack).length > 0;
  if (msg.reactions?.saving) throw new ActionError('counterPending');
  if (msg.reactions?.countered?.ok || hit === missed) gone();
  // Nur im Zug des Angriffs; die SL darf nachtragen.
  if (!isGm && f.turn !== turnKey(ctx.combat)) gone();
  if (!afterDamage && fixedDamage(ctx, msg.id).length) throw new ActionError('featureDamage');
  return { msg, attack: msg.attack };
}

/** Treffer verstärken: Bedingung prüfen, bezahlen, würfeln, am Eintrag speichern. */
export function strike(
  ctx: CasterCtx,
  req: Extract<ClientMessage, { type: 'feature.strike' }>,
): void {
  const { msg, attack } = loadStrike(ctx, req.messageId);
  const f = attack.features!;
  const done = attack.extras ?? [];
  if (done.some((x) => x.feature === req.feature)) gone();
  const c = sheetOf(ctx, f.as);
  if (!c) return gone();
  const picks = req.feature === 'sneak' ? (req.cunning ?? []) : [];
  const extra = req.feature === 'sneak' ? sneak(ctx, c, attack, picks) : smite(ctx, c, attack, req);
  const next: AttackResult = { ...attack, extras: [...done, extra] };
  ctx.db.prepare('UPDATE messages SET attack = ? WHERE id = ?').run(JSON.stringify(next), msg.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...msg, attack: next });
  if (picks.length) applyCunning(ctx, c, { ...msg, attack: next }, picks, req.lang);
}

function sneak(
  ctx: CasterCtx,
  c: Character,
  attack: AttackResult,
  picks: readonly CunningStrike[],
): AttackExtra {
  const full = attack.features?.sneak;
  if (!full) return gone();
  // Raffinierter Schlag kostet Würfel; die Wahl prüfen, bevor etwas gebucht wird.
  const dice = cunningDice(ctx, c, attack, full, picks);
  const isGm = ctx.viewer.role === 'gm';
  const self = ctx.combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  // Trägt die SL einen früheren Zug nach, bleibt der laufende unberührt.
  const current = attack.features?.turn === turnKey(ctx.combat);
  if (self?.sneaked && current && !isGm) throw new ActionError('sneakUsed');
  const expression = `${dice}d6`;
  const thrown = damageExpression(expression, attack.crit);
  const roll = throwExtra(ctx.hand, { known: thrown, expression: thrown, name: c.name }, ctx.rng);
  if (self && current)
    ctx.commitCombat({
      ...ctx.combat,
      combatants: ctx.combat.combatants.map((x) =>
        x.id === self.id ? { ...x, sneaked: true } : x,
      ),
    });
  const { damageType } = attack;
  const [target] = attack.targets;
  return {
    feature: 'sneak',
    dice: expression,
    roll,
    ...(damageType ? { damageType } : {}),
    ...(target?.defense ? { defense: target.defense } : {}),
  };
}

function smite(
  ctx: FeatureCtx,
  c: Character,
  attack: AttackResult,
  { slot: wanted, free: unpaid }: { slot?: number | undefined; free?: boolean | undefined },
): AttackExtra {
  if (!attack.features?.smite || classLevel(c, 'paladin') < SMITE_LEVEL) return gone();
  const edition = editionOf(ctx);
  const { spell } = rulesOf(edition).smite;
  // 2024 ist es ein Zauber mit Bonusaktion: nicht im Kampfrausch und nur im eigenen Zug.
  if (spell && raging(c)) throw new ActionError('rageSpell', { name: c.name });
  if (spell && ctx.viewer.role !== 'gm' && ctx.combat.active && !onTurn(ctx, ctx.combat, c.id))
    throw new ActionError('featureTurn');
  if (unpaid && !freeSmite(edition, c)) throw new ActionError('noUses');
  const free = freeSlots(c.values, 1);
  const pick = wanted === undefined ? free[0] : free.find((s) => s.level === wanted);
  if (!unpaid && !pick) throw new ActionError('noSpellSlot');
  const level = unpaid ? 1 : pick!.level;
  const pay = spell ? ctx.plan(c.id, 'bonus') : () => undefined;
  const target = getOne(ctx.db, 'tokens', toToken, attack.targets[0]!.tokenId, ctx.advId);
  const diceFor = (unholy: boolean) => `${smiteDice(edition, level, unholy)}d8`;
  const expression = diceFor(isUnholy(sheetOf(ctx, target?.characterId ?? null)));
  const roll = throwExtra(
    ctx.hand,
    {
      known: damageExpression(diceFor(false), attack.crit),
      expression: damageExpression(expression, attack.crit),
      name: c.name,
    },
    ctx.rng,
  );
  write(ctx, c, {
    values: unpaid
      ? { ...c.values, [SMITE_FREE_KEY]: true }
      : markSlotTurn(ctx, c, { ...c.values, [slotKey(level)]: pick!.left - 1 }),
  });
  pay();
  return {
    feature: 'smite',
    dice: expression,
    roll,
    damageType: 'radiant',
    ...(unpaid ? {} : { slot: level }),
    ...(target ? defenseField(ctx.db, ctx.advId, target, 'radiant') : {}),
  };
}
