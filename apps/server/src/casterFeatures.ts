import {
  CREATED_SLOT_MAX,
  abilityModifier,
  searDice,
  type AttackRider,
  type DamageType,
  SLOT_COST,
  STUN_ROUNDS,
  TURN_RANGE_M,
  TURN_ROUNDS,
  UNARMED_RANGE,
  canRecover,
  changePool,
  damagedTargets,
  destroyCr,
  fieldNumber,
  kiDc,
  kindOfSheet,
  ruleLevel,
  KI_LEVEL,
  poolLeft,
  poolMax,
  recoveryBudget,
  resistsTurning,
  PRESERVE_RANGE_M,
  preservePoints,
  rollDice,
  sheetCr,
  slotKey,
  spellSlots,
  turnedKinds,
  unarmedName,
  unarmedStrike,
  flurryBlows,
  kiStepOf,
  maySlot,
  rulesOf,
  type SaveAbility,
  type AttackResult,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type KiAction,
  type RecoveryPool,
  type Message,
  type SaveCondition,
  type SaveResult,
  type Token,
  type Turning,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { onTurn } from './attack';
import { writeSheet } from './bardic';
import { HandProbe, type Hand } from './handDice';
import { abjureFoes, divineSense, divineSpark } from './divinity';
import { savage, seek } from './reattack';
import { UNABLE, gone, loadStrike, say, turnKey, type FeatureCtx } from './classFeatures';
import { setTokenCondition, type ConditionCtx } from './conditions';
import { speakerCombatant } from './economy';
import { planPool } from './heal';
import type { Push } from './maneuver';
import { linkedTokens } from './hplink';
import { empower, ownSheet, requirePool } from './metamagic';
import { editionOf, getOne, toCharacter, toMessage, toScene, toToken } from './repo';
import { metersBetween, type ReactionCtx } from './reactionCore';
import { fixedDamage } from './appliedDamage';
import { sanctify } from './sacredWeapon';
import { GM_SERVER, castSpell, npcTargets, rollSaves, type RolledSaves } from './save';
import { sceneTokens, visibilityContext, visibleEntity, visibleMessage } from './visibility';
import { owns } from './standIn';

/**
 * Klassenmerkmale der Zauberwirkenden (Regeln: shared/caster-features.ts, monk.ts): Ki-Aktionen,
 * Betäubender Schlag, Untote vertreiben, Zauberpunkte und Plätze, Arkane Erholung. Metamagie beim
 * Wirken steht in metamagic.ts.
 */

type DiceRoll = Extract<ClientMessage, { type: 'dice.roll' }>;
type UseMessage = Extract<ClientMessage, { type: 'caster.use' }>;

export interface CasterCtx extends FeatureCtx {
  /** Eintrag ins Protokoll, dessen Kennung gebraucht wird. */
  send: (m: NewMessage, asGm?: boolean) => Message;
  finishSaves: (u: RolledSaves) => void;
  /** Angriff prüfen, ohne ihn auszuführen (wirft wie der echte); `probe` sieht seine Würfel. */
  tryAttack: (msg: DiceRoll, probe?: Hand) => void;
  /** Angriff, dessen Aktion schon bezahlt ist; `own` = Augen für diesen Angriff. */
  attack: (msg: DiceRoll, own?: Hand) => void;
  reactions: () => ReactionCtx;
  /** Zusatzwirkung eines Treffers auslösen. */
  rider: (message: Message, rider: AttackRider) => void;
  /** Figur weggestoßen: Fallen, Gruben und Kanten am neuen Platz. */
  pushed: (push: Push) => void;
}

const load = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, id: string | null): Character | null =>
  id ? (getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? null) : null;

// ---- Rettungswurf eines Merkmals ----

export interface FeatureSave {
  text: string;
  i18n: NewMessage['i18n'];
  hidden: boolean;
  targetIds: string[];
  ability: SaveAbility;
  dc: number;
  condition?: SaveCondition;
  /** Schaden bei misslungener Rettung (echte Würfel fragen vor dem Bezahlen). */
  damage?: string;
  damageType?: DamageType;
  half?: boolean;
  /** Der Server wirft den Schaden: Schon die Frage verriete, wer betroffen ist. */
  closed?: true;
  /** Bezahlen, sobald gewürfelt ist und nichts mehr scheitern kann. */
  pay?: () => void;
  /** Endet bei Schaden, außer dem des Treffers `cause`. */
  fragile?: true;
  cause?: string;
  daze?: true;
  /** Fehlt = bleibt, bis etwas ihn aufhebt (liegend). */
  rounds?: number;
  repeat?: boolean;
  /** Betäubender Schlag (2024): endet mit dem Zugbeginn dieses Teilnehmers. */
  until?: string;
  shaken?: boolean;
  destroy?: number;
  /** Ziele mit Vorteil auf den Wurf. */
  favored?: readonly string[];
  /** Magische Wirkung (Göttliche Macht): Magieresistenz zählt. */
  magic?: true;
}

/** Ziele zum Rettungswurf bitten; NSC würfeln sofort, wenn die SL das Merkmal einsetzt. */
export function postSave(ctx: CasterCtx, c: Character, req: FeatureSave): void {
  const token = getOne(ctx.db, 'tokens', toToken, req.targetIds[0]!, ctx.advId);
  const saveCtx = {
    db: ctx.db,
    advId: ctx.advId,
    activeSceneId: ctx.viewer.role === 'gm' ? (token?.sceneId ?? null) : ctx.activeSceneId,
    viewer: ctx.viewer,
    // Zwei Rettungswürfe hintereinander: Der erste kann Marken verbraucht haben.
    combat: ctx.currentCombat(),
  };
  const { ability, dc, condition, rounds, repeat, targetIds } = req;
  const cast = castSpell(
    saveCtx,
    {
      targetIds,
      ability,
      dc,
      half: !!req.half,
      ...(condition ? { condition } : {}),
      ...(req.damage ? { damage: req.damage } : {}),
      ...(req.damageType ? { damageType: req.damageType } : {}),
      ...(rounds ? { rounds } : {}),
      ...(repeat ? { repeat } : {}),
      ...(req.magic ? { magic: true } : {}),
    },
    ctx.rng,
    req.damage && !req.closed ? ctx.hand : undefined,
  );
  req.pay?.();
  const save: SaveResult = {
    ...cast.save,
    ...(req.until ? { until: req.until } : {}),
    ...(req.shaken ? { shaken: true } : {}),
    ...(req.fragile ? { fragile: true } : {}),
    ...(req.cause ? { cause: req.cause } : {}),
    ...(req.daze ? { daze: true } : {}),
    ...(req.destroy !== undefined ? { destroy: req.destroy } : {}),
    targets: cast.save.targets.map((x) =>
      req.favored?.includes(x.tokenId) ? { ...x, mode: 'advantage' as const } : x,
    ),
  };
  const msg = ctx.send({
    kind: cast.roll ? 'roll' : 'chat',
    text: req.text,
    i18n: req.i18n ?? null,
    roll: cast.roll,
    save,
    hidden: req.hidden,
    characterName: c.name,
    who: { speaker: c.id },
    sceneId: saveCtx.activeSceneId,
    about: targetIds,
    target: null,
  });
  if (ctx.viewer.role !== 'gm') return;
  const npcs = npcTargets(saveCtx, save.targets);
  const rolled = npcs.length
    ? rollSaves({ ...saveCtx, viewer: GM_SERVER }, msg.id, npcs, ctx.rng)
    : null;
  if (rolled) ctx.finishSaves(rolled);
}

/** Bleibt das Merkmal eines SL-Bogens geheim? Ja, solange keine Figur davon zu sehen ist. */
export const unseen = (ctx: ConditionCtx, c: Character): boolean =>
  c.ownerPlayerId === null && linkedTokens(ctx.db, ctx.advId, c.id).every((t) => t.hidden);

// ---- Ki ----

/** Vorrat bezahlen und die Aktion abbuchen; erst danach wirkt das Merkmal. */
function payKi(ctx: CasterCtx, c: Character, lang: 'de' | 'en' | undefined, cost = 1): void {
  const pay = ctx.plan(c.id, 'bonus');
  if (cost) writeSheet(ctx, c, { items: changePool(c, 'ki', -cost, lang) });
  pay();
}

/** Protokollzeile einer Ki-Aktion; 2024 heißen die Punkte Fokuspunkte. */
function sayKi(ctx: CasterCtx, c: Character, action: KiAction, text: string, cost = 1): void {
  const focus = rulesOf(editionOf(ctx)).monk.freeSteps;
  const price = cost ? (focus ? ' (1 Fokuspunkt)' : ' (1 Ki)') : '';
  const key = `${focus ? 'logFocus' : 'logKi'}_${action}`;
  say(ctx, c, `${c.name}: ${text}${price}.`, key, { name: c.name });
}

function flurry(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  const isGm = ctx.viewer.role === 'gm';
  const self = ctx.combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  const edition = editionOf(ctx);
  if (rulesOf(edition).monk.flurryAfterAttack && self && self.action !== 'attack' && !isGm)
    throw new ActionError('flurryFirst');
  const targets = [...new Set(msg.targetIds)];
  const strike = unarmedStrike(edition, c);
  if (!targets.length || !strike) throw new ActionError('flurryTarget');
  const blow = (id: string): DiceRoll => ({
    type: 'dice.roll',
    expression: strike.attack,
    label: unarmedName(c),
    as: c.id,
    attack: {
      targetIds: [id],
      damage: strike.damage,
      damageType: 'bludgeoning',
      range: UNARMED_RANGE,
    },
  });
  const blows = Array.from({ length: flurryBlows(edition, c) }, (_, i) =>
    blow(targets[i % targets.length]!),
  );
  // Alle Schläge vorab prüfen: Danach ist bezahlt. Die Augen aller Schläge fragt ein Fenster ab,
  // eine Frage je Schlag verriete, ob der vorige traf.
  const asked = blows.map((b) => {
    const probe = new HandProbe();
    ctx.tryAttack(b, probe);
    return probe.parts;
  });
  const hands = ctx.hand?.split(asked, c.name);
  payKi(ctx, c, msg.lang);
  sayKi(ctx, c, 'flurry', 'Schlaghagel');
  blows.forEach((b, i) => ctx.attack(b, hands?.[i]));
}

const STEP_TEXT: Readonly<Record<Exclude<KiAction, 'flurry'>, string>> = {
  patientDefense: 'Geduldige Verteidigung, weicht aus',
  stepDash: 'Schritt des Windes, Spurt',
  stepDisengage: 'Schritt des Windes, löst sich',
  freeDisengage: 'Geduldige Verteidigung, löst sich',
  freeDash: 'Schritt des Windes, Spurt',
};

function kiStep(
  ctx: CasterCtx,
  c: Character,
  action: Exclude<KiAction, 'flurry'>,
  msg: UseMessage,
): void {
  const step = kiStepOf(editionOf(ctx), action);
  if (!step) throw new ActionError('featureMissing');
  const { cost, ...effect } = step;
  if (cost) requirePool(c, 'ki', cost, 'Ki');
  const isGm = ctx.viewer.role === 'gm';
  const self = ctx.combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  if (!self) throw new ActionError('featureTurn');
  payKi(ctx, c, msg.lang, cost);
  const combat = ctx.currentCombat();
  ctx.commitCombat({
    ...combat,
    combatants: combat.combatants.map((x) => (x.id === self.id ? { ...x, ...effect } : x)),
  });
  sayKi(ctx, c, action, STEP_TEXT[action], cost);
}

function useKi(ctx: CasterCtx, c: Character, action: KiAction, msg: UseMessage): void {
  if (ruleLevel(c, 'ki') < KI_LEVEL) throw new ActionError('featureMissing');
  if (action !== 'flurry') return kiStep(ctx, c, action, msg);
  requirePool(c, 'ki', 1, 'Ki');
  flurry(ctx, c, msg);
}

// ---- Göttliche Macht ----

const TURN_TEXT: Readonly<Record<Turning, readonly [string, string]>> = {
  turnUndead: ['Untote vertreiben', 'Turn Undead'],
  turnUnholy: ['Unheilige vertreiben', 'Turn the Unholy'],
};

/** Sichtbare Figuren der passenden Art in Reichweite; ohne eigene Figur zählt die ganze Szene. */
function turnTargets(ctx: CasterCtx, c: Character, turning: Turning): Token[] {
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  if (!scene) return [];
  const all = sceneTokens(ctx.db, ctx.advId, scene);
  const vis = visibilityContext(ctx.activeSceneId, scene, () => all);
  const mine = all.filter((t) => t.characterId === c.id);
  const kinds = turnedKinds(editionOf(ctx), c, turning);
  const dist = metersBetween(scene);
  return all.filter((t) => {
    if (t.characterId === c.id || t.hp === 0 || t.conditions.includes('dead')) return false;
    const kind = kindOfSheet(load(ctx, t.characterId));
    if (!kind || !kinds.includes(kind) || !visibleEntity(ctx.viewer, 'token', t, vis)) return false;
    return !mine.length || mine.some((m) => dist(m, t) <= TURN_RANGE_M);
  });
}

function turnAway(ctx: CasterCtx, c: Character, turning: Turning, msg: UseMessage): void {
  const edition = editionOf(ctx);
  if (!turnedKinds(edition, c, turning).length) throw new ActionError('featureMissing');
  const pay = planChannel(ctx, c, msg.lang);
  const targets = turnTargets(ctx, c, turning);
  const [de, en] = TURN_TEXT[turning];
  if (!targets.length) {
    pay();
    const text = `${c.name}: ${de}, keine Wirkung.`;
    say(ctx, c, text, `logTurnNone_${turning}`, { name: c.name });
    return;
  }
  const destroy = turning === 'turnUndead' ? destroyCr(edition, c) : null;
  // Untote versengen (2024): Dieser Schaden beendet das Vertreiben nicht.
  const sear = turning === 'turnUndead' ? searDice(edition, c) : null;
  postSave(ctx, c, {
    text: msg.lang === 'en' ? en : de,
    i18n: { key: `turn_${turning}`, params: {} },
    hidden: unseen(ctx, c),
    targetIds: targets.map((t) => t.id),
    ability: 'wis',
    dc: channelDc(c, 'wis'),
    pay,
    ...(sear ? { damage: sear, damageType: 'radiant' as const, closed: true as const } : {}),
    condition: 'turned',
    magic: true,
    rounds: TURN_ROUNDS,
    ...(destroy !== null ? { destroy } : {}),
    favored: targets.filter((t) => resistsTurning(load(ctx, t.characterId))).map((t) => t.id),
  });
}

/** Eine Nutzung der Göttlichen Macht und die Aktion; bezahlt, sobald die Rückgabe läuft. */
export function planChannel(
  ctx: CasterCtx,
  c: Character,
  lang: 'de' | 'en' | undefined,
  cost: 'action' | 'bonus' = 'action',
): () => void {
  requirePool(c, 'channel', 1, 'Göttliche Macht');
  const pay = ctx.plan(c.id, cost);
  return () => {
    writeSheet(ctx, c, { items: changePool(c, 'channel', -1, lang) });
    pay();
  };
}

/** Zauber-SG vom Bogen, sonst 8 + Übungsbonus + Attribut der Klasse. */
export const channelDc = (c: Character, ability: 'wis' | 'cha'): number =>
  fieldNumber(c.values['spellDc']) ||
  8 + (fieldNumber(c.values['prof']) ?? 2) + abilityModifier(fieldNumber(c.values[ability]) ?? 10);

/** Leben bewahren: Punkte stehen am Protokolleintrag, der Kleriker verteilt sie dort. */
function preserveLife(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  const points = preservePoints(c);
  if (points <= 0) throw new ActionError('featureMissing');
  requirePool(c, 'channel', 1, 'Göttliche Macht');
  const heal = planPool(ctx, msg.as, msg.targetIds ?? [], {
    range: PRESERVE_RANGE_M,
    pool: { half: true },
  });
  if (!heal) throw new ActionError('healNobody');
  const pay = ctx.plan(c.id, 'action');
  writeSheet(ctx, c, { items: changePool(c, 'channel', -1, msg.lang) });
  pay();
  ctx.send({
    kind: 'roll',
    text: msg.lang === 'en' ? 'Preserve Life' : 'Leben bewahren',
    i18n: { key: 'preserveLife', params: {} },
    roll: rollDice(String(points), ctx.rng),
    heal,
    hidden: unseen(ctx, c),
    characterName: c.name,
    who: { speaker: c.id },
    sceneId: ctx.activeSceneId,
    about: heal.targets.map((x) => x.tokenId),
    target: null,
  });
}

/** Untote zerstören: Wer gescheitert ist und höchstens den HG hat, vergeht statt zu fliehen. */
export function destroyedTargets(
  ctx: Pick<ConditionCtx, 'db' | 'advId'>,
  save: SaveResult,
  failed: readonly string[],
): Token[] {
  const { destroy } = save;
  if (destroy === undefined) return [];
  return failed.flatMap((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    const cr = t && sheetCr(load(ctx, t.characterId));
    return t && typeof cr === 'number' && cr <= destroy ? [t] : [];
  });
}

/** Kommt der Schaden aus dem Vertreiben selbst (Untote versengen, 2024)? */
function searing(ctx: ConditionCtx, source: string | undefined): boolean {
  if (!source) return false;
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(source, ctx.advId) as Record<string, unknown> | undefined;
  return !!row && toMessage(row).save?.condition === 'turned';
}

/** Schaden beendet das Vertreiben; liefert den Kampfstand, falls er sich ändert. */
export function breakTurning(
  ctx: ConditionCtx,
  combat: Combat,
  id: string,
  source?: string,
): Combat | null {
  const token = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const tokens = token ? [token] : linkedTokens(ctx.db, ctx.advId, id);
  const sheet = load(ctx, token ? token.characterId : id);
  const turned = [...tokens, ...(sheet ? [sheet] : [])].some((x) =>
    x.conditions.includes('turned'),
  );
  if (!turned || searing(ctx, source)) return null;
  tokens.forEach((t) => setTokenCondition(ctx, t.id, 'turned', false));
  const hit = (c: Combatant) =>
    (!!sheet && c.characterId === sheet.id) || tokens.some((t) => t.id === c.tokenId);
  if (!combat.combatants.some((c) => hit(c) && c.effects.some((e) => e.condition === 'turned')))
    return null;
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      hit(c) ? { ...c, effects: c.effects.filter((e) => e.condition !== 'turned') } : c,
    ),
  };
}

// ---- Zauberpunkte, Zauberplätze ----

function convert(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  const level = msg.slots?.[0];
  if (poolMax(c, 'sorcery') <= 0) throw new ActionError('featureMissing');
  const slot = spellSlots(c.values).find((s) => s.level === level);
  const toPoints = msg.action === 'slotToPoints';
  if (!slot) throw new ActionError(toPoints ? 'noSpellSlot' : 'slotFull');
  if (toPoints && slot.left <= 0) throw new ActionError('noSpellSlot');
  if (toPoints && poolLeft(c, 'sorcery') >= poolMax(c, 'sorcery'))
    throw new ActionError('poolFull');
  if (!toPoints && (slot.level > CREATED_SLOT_MAX || slot.left >= slot.max))
    throw new ActionError('slotFull');
  const edition = editionOf(ctx);
  if (!toPoints && !maySlot(edition, c, slot.level)) throw new ActionError('sorcererLevel');
  // Über das Höchste hinaus verfällt der Rest.
  const room = poolMax(c, 'sorcery') - poolLeft(c, 'sorcery');
  const points = toPoints ? Math.min(slot.level, room) : SLOT_COST[slot.level - 1]!;
  if (!toPoints) requirePool(c, 'sorcery', points, 'Zauberpunkte');
  const free = toPoints && rulesOf(edition).freeSlotToPoints;
  const pay = free ? () => undefined : ctx.plan(c.id, 'bonus');
  writeSheet(ctx, c, {
    items: changePool(c, 'sorcery', toPoints ? points : -points, msg.lang),
    values: { ...c.values, [slotKey(slot.level)]: slot.left + (toPoints ? -1 : 1) },
  });
  pay();
  const text = toPoints
    ? `${c.name} wandelt einen Zauberplatz (Grad ${slot.level}) in ${points} Zauberpunkte um.`
    : `${c.name} schafft für ${points} Zauberpunkte einen Zauberplatz (Grad ${slot.level}).`;
  const params = { name: c.name, level: slot.level, n: points };
  say(ctx, c, text, toPoints ? 'logSlotToPoints' : 'logPointsToSlot', params);
}

const RECOVERY_LOG: Readonly<Record<RecoveryPool, { name: string; key: string }>> = {
  recovery: { name: 'Arkane Erholung', key: 'logRecovery' },
  natural: { name: 'Natürliche Erholung', key: 'logRecoveryNatural' },
};

function recover(ctx: CasterCtx, c: Character, pool: RecoveryPool, msg: UseMessage): void {
  if (poolMax(c, pool) <= 0) throw new ActionError('featureMissing');
  if (ctx.combat.active && speakerCombatant({ ...ctx, isGm: true }, c.id))
    throw new ActionError('recoveryCombat');
  if (poolLeft(c, pool) <= 0) throw new ActionError('noUses');
  const levels = msg.slots ?? [];
  if (!canRecover(c, levels, pool))
    throw new ActionError('recoverySlots', { n: recoveryBudget(c, pool) });
  const back = (level: number) => levels.filter((l) => l === level).length;
  const slots = spellSlots(c.values).map((s) => [slotKey(s.level), s.left + back(s.level)]);
  writeSheet(ctx, c, {
    items: changePool(c, pool, -1, msg.lang),
    values: { ...c.values, ...Object.fromEntries(slots) },
  });
  const list = [...levels].sort((a, b) => a - b).join(', ');
  const { name, key } = RECOVERY_LOG[pool];
  const text = `${c.name}: ${name}, Zauberplätze zurück (Grad ${list}).`;
  say(ctx, c, text, key, { name: c.name, list });
}

// ---- Einstieg ----

export function useCaster(ctx: CasterCtx, msg: UseMessage): void {
  const c = ownSheet(ctx, msg.as);
  if (c.form) throw new ActionError('formActive');
  if (c.conditions.some((x) => UNABLE.includes(x))) throw new ActionError('forbidden');
  if (msg.action === 'recovery' || msg.action === 'natural')
    return recover(ctx, c, msg.action, msg);
  if (ctx.viewer.role !== 'gm' && ctx.combat.active && !onTurn(ctx, ctx.combat, c.id))
    throw new ActionError('featureTurn');
  switch (msg.action) {
    case 'turnUndead':
    case 'turnUnholy':
      return turnAway(ctx, c, msg.action, msg);
    case 'preserveLife':
      return preserveLife(ctx, c, msg);
    case 'divineSpark':
      return divineSpark(ctx, c, msg);
    case 'abjureFoes':
      return abjureFoes(ctx, c, msg);
    case 'divineSense':
      return divineSense(ctx, c, msg);
    case 'sacredWeapon':
      return sanctify(ctx, c, msg.weapon, msg.lang);
    case 'slotToPoints':
    case 'pointsToSlot':
      return convert(ctx, c, msg);
    default:
      return useKi(ctx, c, msg.action, msg);
  }
}

// ---- Merkmale an einer Nachricht ----

export function saveAttack(ctx: CasterCtx, msg: Message, attack: AttackResult): void {
  ctx.db.prepare('UPDATE messages SET attack = ? WHERE id = ?').run(JSON.stringify(attack), msg.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...msg, attack });
}

/** Betäubender Schlag: Treffer kostet 1 Ki, das Ziel rettet auf Konstitution. */
function stun(ctx: CasterCtx, messageId: string, lang: 'de' | 'en' | undefined): void {
  const { msg, attack } = loadStrike(ctx, messageId, true);
  if (!attack.features?.stun) return gone();
  const c = load(ctx, attack.features.as);
  if (!c) return gone();
  requirePool(c, 'ki', 1, 'Ki');
  const targetIds = damagedTargets(attack).map((x) => x.tokenId);
  const brief = rulesOf(editionOf(ctx)).monk.shortStun;
  const isGm = ctx.viewer.role === 'gm';
  const self = ctx.combat.active ? speakerCombatant({ ...ctx, isGm }, c.id) : undefined;
  if (brief && self?.stunned && !isGm) throw new ActionError('stunUsed');
  // Erst eintragen: Ist das Ziel nicht mehr da, kostet der Versuch nichts.
  postSave(ctx, c, {
    text: lang === 'en' ? 'Stunning Strike' : 'Betäubender Schlag',
    i18n: { key: 'stunningStrike', params: {} },
    hidden: msg.hidden,
    targetIds,
    ability: 'con',
    dc: kiDc(c),
    condition: 'stunned',
    rounds: STUN_ROUNDS,
    ...(brief && self ? { until: self.id, shaken: true } : {}),
  });
  if (brief && self) {
    const combat = ctx.currentCombat();
    ctx.commitCombat({
      ...combat,
      combatants: combat.combatants.map((x) => (x.id === self.id ? { ...x, stunned: true } : x)),
    });
  }
  writeSheet(ctx, c, { items: changePool(c, 'ki', -1, lang) });
  const { stun: _s, ...features } = attack.features;
  saveAttack(ctx, msg, { ...attack, features });
}

function loadCast(ctx: CasterCtx, id: string): Message {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId) as Record<string, unknown> | undefined;
  const msg = row ? toMessage(row) : null;
  if (!msg || !visibleMessage(ctx.viewer, msg))
    throw new ActionError('notFound', { what: 'message' });
  return msg;
}

/** Schaden eines Zaubers mit Rettungswurf verstärken, solange er noch nicht verteilt ist. */
function empowerSave(ctx: CasterCtx, msg: Message): void {
  const offer = msg.save?.empower;
  if (!msg.save || !offer || !msg.roll) return gone();
  const isGm = ctx.viewer.role === 'gm';
  if (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, offer.owner))
    throw new ActionError('forbidden');
  if (msg.reactions?.saving) throw new ActionError('counterPending');
  if (msg.reactions?.countered?.ok || (!isGm && offer.turn !== turnKey(ctx.combat))) gone();
  if (fixedDamage(ctx, msg.id).length) throw new ActionError('featureDamage');
  const c = load(ctx, offer.as);
  if (!c) return gone();
  const roll = empower(ctx, c, msg.roll, msg.hidden);
  const { empower: _e, ...save } = msg.save;
  ctx.db
    .prepare('UPDATE messages SET roll = ?, save = ? WHERE id = ?')
    .run(JSON.stringify(roll), JSON.stringify(save), msg.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...msg, roll, save });
}

function empowerAttack(ctx: CasterCtx, messageId: string): void {
  const { msg, attack } = loadStrike(ctx, messageId);
  if (!attack.features?.empower || !attack.damage) return gone();
  const c = load(ctx, attack.features.as);
  if (!c) return gone();
  const damage = empower(ctx, c, attack.damage, msg.hidden);
  const { empower: _e, ...features } = attack.features;
  saveAttack(ctx, msg, { ...attack, damage, features });
}

export function boost(ctx: CasterCtx, req: Extract<ClientMessage, { type: 'caster.boost' }>): void {
  if (req.boost === 'stun') return stun(ctx, req.messageId, req.lang);
  if (req.boost === 'seek') return seek(ctx, req.messageId);
  if (req.boost === 'savage') return savage(ctx, req.messageId);
  const msg = loadCast(ctx, req.messageId);
  return msg.save ? empowerSave(ctx, msg) : empowerAttack(ctx, msg.id);
}
