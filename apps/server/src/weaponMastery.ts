import {
  FORCEFUL_M,
  OFFHAND_SUFFIX,
  PUSH_M,
  addMark,
  adjacent,
  consumeMarks,
  crossesWall,
  damagedTargets,
  dropMarksOf,
  grapplerOf,
  heightOf,
  isOnTurn,
  masteryOf,
  metersPerCell,
  movementWalls,
  pushDirection,
  rulesOf,
  sizeRank,
  weaponAttack,
  weaponByLabel,
  weaponRange,
  type AttackFeatures,
  type AttackResult,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type HitEffect,
  type TacticalSwap,
  TACTICAL_SWAPS,
  isTacticalSwap,
  type MarkKind,
  type Message,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { carryAlong } from './carry';
import { postSave, saveAttack, type CasterCtx } from './casterFeatures';
import { gone, loadStrike, say } from './classFeatures';
import { saveCombat } from './combat';
import type { Db } from './db';
import { speakerCombatant, type EconomyCtx } from './economy';
import { linkedTokens } from './hplink';
import { letGo } from './hitEffect';
import type { Push } from './maneuver';
import { editionOf, getAdventure, getOne, toCharacter, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import { buffTargets } from './save';

/**
 * Waffenbeherrschung (Regeln: shared/weapon-mastery.ts) und die Wirkungen des Brutalen Hiebs:
 * Marken setzt der Treffer von selbst, Umstoßen, Stoßen und Spalten löst der Angreifer aus.
 */

type MasteryRequest = Extract<ClientMessage, { type: 'feature.mastery' }>;

/** Größte Kategorie, die sich wegstoßen und umwerfen lässt: groß. */
const LARGE = 3;
export const isMovable = (t: Pick<Token, 'size'>): boolean => sizeRank(t.size) <= LARGE;

/** Teilnehmer zur Figur; gleichartige NSC teilen sich einen Bogen, darum zählt zuerst die Figur. */
export const combatantFor = (
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId'>,
): Combatant | undefined =>
  combat.combatants.find((c) => c.tokenId === t.id) ??
  combat.combatants.find((c) => !c.tokenId && !!t.characterId && c.characterId === t.characterId);

// ---- Marken ----

const MARKING: Readonly<Partial<Record<string, MarkKind>>> = {
  sap: 'sap',
  vex: 'vex',
  slow: 'slow',
};

const marksOf = (f: AttackFeatures): MarkKind[] => {
  const own = f.mastery && MARKING[f.mastery];
  return [
    ...(own ? [own] : []),
    ...(f.hamstring ? (['hamstring'] as const) : []),
    ...(f.staggering ? (['staggered', 'offGuard'] as const) : []),
    ...(f.sundering ? (['sundered'] as const) : []),
  ];
};

const strikes = (a: AttackResult | null | undefined): boolean =>
  !!a?.damage && damagedTargets(a).length > 0;

/**
 * Marken an das Ergebnis des Angriffs anpassen: neuer Treffer setzt sie, ein nachträglicher
 * Fehlschlag (Wiederwurf, Schild, Schutz, Gegenzauber) nimmt sie zurück. Liefert den Kampfstand.
 */
export function settleMarks(
  ctx: { db: Db; rooms: Rooms; advId: string },
  msg: Pick<Message, 'id' | 'attack'>,
  before: AttackResult | null = null,
): Combat | null {
  const { attack } = msg;
  const f = attack?.features;
  const kinds = f ? marksOf(f) : [];
  const now = strikes(attack);
  if (!attack || !f || !kinds.length || now === strikes(before)) return null;
  const combat = getAdventure(ctx.db, ctx.advId)?.combat;
  if (!combat?.active) return null;
  const target = getOne(ctx.db, 'tokens', toToken, attack.targets[0]?.tokenId ?? '', ctx.advId);
  const hit = target && combatantFor(combat, target);
  const by = speakerCombatant({ ...ctx, combat, isGm: false }, f.as ?? '');
  if (now && (!hit || !by)) return null;
  const next = now
    ? kinds.reduce(
        (c, kind) =>
          addMark(c, hit!.id, {
            kind,
            by: by!.id,
            src: msg.id,
            ...(kind === 'vex' && isOnTurn(combat, by!) ? { fresh: true } : {}),
          }),
        combat,
      )
    : dropMarksOf(combat, msg.id);
  if (next === combat) return null;
  saveCombat(ctx.db, ctx.rooms, ctx.advId, next);
  return next;
}

/** Angriff ausgeführt: Auslaugen, Plagen, „erschüttert“, Trümmerhieb und der angesagte Brutale Hieb sind verbraucht. */
export function spendMarks(
  ctx: { db: Db; advId: string },
  combat: Combat,
  as: string | null | undefined,
  targetIds: readonly string[],
  brutal: boolean,
): Combat {
  if (!combat.active) return combat;
  const self = as ? speakerCombatant({ ...ctx, combat, isGm: false }, as) : undefined;
  const [only] = targetIds;
  const token =
    targetIds.length === 1 ? getOne(ctx.db, 'tokens', toToken, only!, ctx.advId) : undefined;
  const next = consumeMarks(combat, self?.id, token ? combatantFor(combat, token)?.id : undefined);
  return brutal && self ? patched(next, self.id, { brutal: 'used' }) : next;
}

const patched = (combat: Combat, id: string, change: Partial<Combatant>): Combat => ({
  ...combat,
  combatants: combat.combatants.map((c) => (c.id === id ? { ...c, ...change } : c)),
});

// ---- Zweite Waffe ----

/**
 * Angriff mit der leichten Zweitwaffe (2024): einmal je Zug, mit „Einkerben“ in der Angriffsaktion
 * statt als Bonusaktion. null = der Regelstand zählt nicht mit. Wirft, wenn schon geschehen.
 */
export function planOffhand(
  econ: EconomyCtx,
  sheet: Character | null,
  label: string | undefined,
): { nick: boolean; mark: (combat: Combat) => Combat } | null {
  const edition = editionOf(econ);
  if (!rulesOf(edition).offhandOnce || !sheet || !label?.endsWith(OFFHAND_SUFFIX)) return null;
  const weapon = weaponByLabel(sheet.items, label);
  const self = weapon && econ.combat.active ? speakerCombatant(econ, sheet.id) : undefined;
  if (!self || !isOnTurn(econ.combat, self)) return null;
  if (self.offhand && !econ.isGm) throw new ActionError('offhandUsed');
  return {
    nick: self.action === 'attack' && masteryOf(edition, sheet, weapon) === 'nick',
    mark: (combat) => patched(combat, self.id, { offhand: true }),
  };
}

// ---- Folgen per Knopf ----

const cellsFor = (scene: Scene, meters: number): number =>
  Math.max(1, Math.round(meters / metersPerCell(scene)));

/** Figur in gerader Linie wegstoßen, bis eine Wand im Weg ist; null = kein Platz. */
function shoveAway(
  ctx: CasterCtx,
  from: Token,
  target: Token,
  scene: Scene,
  meters: number,
): Push | null {
  const walls = movementWalls(scene.walls, scene.doors);
  const dir = pushDirection(from, target);
  const height = heightOf(target);
  let to = { x: target.x, y: target.y };
  for (let i = cellsFor(scene, meters); i > 0; i--) {
    const next = { x: to.x + dir.x * scene.gridSize, y: to.y + dir.y * scene.gridSize };
    if (crossesWall(to.x, to.y, next.x, next.y, walls, height)) break;
    to = next;
  }
  if (to.x === target.x && to.y === target.y) return null;
  // Vom Reittier gestoßen: sitzt danach nicht mehr darauf.
  const { carrier: _off, ...free } = target;
  ctx.db
    .prepare('UPDATE tokens SET x = ?, y = ?, carrier = NULL WHERE id = ?')
    .run(to.x, to.y, target.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'token', { ...free, ...to });
  carryAlong(ctx, target, to, scene);
  return { sceneId: scene.id, tokenId: target.id, from: { x: target.x, y: target.y } };
}

/** Wer nicht mehr daneben steht, ist aus dem Griff frei. */
function releaseApart(ctx: CasterCtx, tokenId: string, scene: Scene): void {
  const combat = ctx.currentCombat();
  const holder = grapplerOf(combat, tokenId);
  const token = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!holder || !token) return;
  const hands = holder.tokenId
    ? [getOne(ctx.db, 'tokens', toToken, holder.tokenId, ctx.advId)]
    : linkedTokens(ctx.db, ctx.advId, holder.characterId ?? '');
  if (hands.some((h) => h && h.sceneId === scene.id && adjacent(h, token, scene.gridSize))) return;
  ctx.commitCombat(letGo(ctx, combat, tokenId));
}

interface Hit {
  c: Character;
  msg: Message;
  features: AttackFeatures;
  target: Token;
}

function push(ctx: CasterCtx, { c, msg, target }: Hit, effect: 'push' | 'forceful'): void {
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  const away = (t: Token) => Math.hypot(t.x - target.x, t.y - target.y);
  const combat = ctx.currentCombat();
  const self = combat.active ? speakerCombatant({ ...ctx, combat, isGm: false }, c.id) : undefined;
  const linked = linkedTokens(ctx.db, ctx.advId, c.id)
    .filter((t) => t.sceneId === target.sceneId)
    .sort((a, b) => away(a) - away(b));
  const from = linked.find((t) => t.id === self?.tokenId) ?? linked[0];
  if (!scene || !from) throw new ActionError('masteryPlace');
  if (scene.zones) throw new ActionError('needsMap');
  const meters = effect === 'push' ? PUSH_M : FORCEFUL_M;
  const moved = shoveAway(ctx, from, target, scene, meters);
  const params = { name: c.name, target: target.name, m: meters };
  const out = msg.hidden || target.hidden ? secretly(ctx) : ctx;
  const [text, key] = moved
    ? [`${c.name} stößt ${target.name} weg.`, 'logMasteryPush']
    : [`${target.name} kann nicht weggestoßen werden (Wand).`, 'logShoveBlocked'];
  say(out, c, text, key, params, [c.id, target.id], target.id);
  if (!moved) return;
  releaseApart(ctx, target.id, scene);
  ctx.pushed(moved);
}

const secretly = (ctx: CasterCtx): CasterCtx => ({
  ...ctx,
  post: (m) => ctx.post({ ...m, hidden: true }),
});

function topple(ctx: CasterCtx, { c, msg, features, target }: Hit, lang?: 'de' | 'en'): void {
  postSave(ctx, c, {
    text: lang === 'en' ? 'Topple' : 'Umstoßen',
    i18n: { key: 'mastery_topple', params: {} },
    hidden: msg.hidden,
    targetIds: [target.id],
    ability: 'con',
    dc: features.dc ?? 10,
    condition: 'prone',
  });
}

/** Spalten: noch ein Angriff mit derselben Waffe gegen eine zweite Kreatur neben der ersten. */
function cleave(ctx: CasterCtx, { c, msg, features, target }: Hit, secondId?: string): void {
  const edition = editionOf(ctx);
  const weapon = weaponByLabel(c.items, features.weapon);
  const strike = weapon && weaponAttack(c, weapon, false, edition, true);
  if (!weapon || !strike) return gone();
  // Unsichtbar und nicht vorhanden geben denselben Fehler.
  if (secondId) buffTargets(ctx, [secondId]);
  const second = secondId ? getOne(ctx.db, 'tokens', toToken, secondId, ctx.advId) : undefined;
  const scene = getOne(ctx.db, 'scenes', toScene, target.sceneId, ctx.advId);
  const fits =
    !!second &&
    !!scene &&
    second.id !== target.id &&
    second.characterId !== c.id &&
    second.sceneId === target.sceneId &&
    adjacent(second, target, scene.gridSize);
  if (!fits) throw new ActionError('cleaveTarget');
  const melee = weaponRange(weapon)?.melee;
  const roll: Extract<ClientMessage, { type: 'dice.roll' }> = {
    type: 'dice.roll',
    expression: strike.attack,
    label: weapon.name,
    as: c.id,
    rollKind: 'attack',
    ...(msg.hidden ? { hidden: true } : {}),
    attack: {
      targetIds: [second.id],
      damage: strike.damage,
      ...(weapon.damageType ? { damageType: weapon.damageType } : {}),
      ...(weapon.onHit ? { onHit: weapon.onHit } : {}),
      ...(melee ? { range: { melee } } : {}),
    },
  };
  const combat = ctx.currentCombat();
  const self = combat.active
    ? speakerCombatant({ ...ctx, combat, isGm: ctx.viewer.role === 'gm' }, c.id)
    : undefined;
  if (self?.cleaved) throw new ActionError('cleaveUsed');
  // Fragt auch nach echten Würfeln, bevor etwas gebucht ist.
  ctx.tryAttack(roll);
  if (self) ctx.commitCombat(patched(combat, self.id, { cleaved: true }));
  ctx.attack(roll);
}

/** Folge am Treffer auslösen; jede geht je Angriff nur einmal. */
export function useMastery(ctx: CasterCtx, req: MasteryRequest): void {
  const { msg, attack } = loadStrike(ctx, req.messageId, true);
  const features = attack.features!;
  const { effect } = req;
  if (!features.effects?.includes(effect)) return gone();
  // Plagen hat schon einem Angriff geholfen: Die Beherrschung ist genutzt.
  if (isTacticalSwap(effect) && features.mastery === 'vex' && isVexSpent(ctx, msg.id))
    return gone();
  if (isTacticalSwap(effect) && effect !== 'swapPush') {
    swapMastery(ctx, msg, attack, effect);
    return;
  }
  const c = getOne(ctx.db, 'characters', toCharacter, features.as, ctx.advId);
  const target = getOne(ctx.db, 'tokens', toToken, attack.targets[0]!.tokenId, ctx.advId);
  if (!c || !target) return gone();
  buffTargets(ctx, [target.id]);
  const hit: Hit = { c, msg, features, target };
  const run: Record<Exclude<HitEffect, 'swapSap' | 'swapSlow'>, () => void> = {
    swapPush: () => push(ctx, hit, 'push'),
    topple: () => topple(ctx, hit, req.lang),
    push: () => push(ctx, hit, 'push'),
    forceful: () => push(ctx, hit, 'forceful'),
    cleave: () => cleave(ctx, hit, req.targetId),
  };
  run[effect as keyof typeof run]();
  if (effect === 'swapPush') {
    swapMastery(ctx, msg, attack, effect);
    return;
  }
  // Eine genutzte Beherrschung lässt sich nicht mehr tauschen, der Brutale Hieb zählt nicht dazu.
  const left = features.effects.filter(
    (x) => x !== effect && (effect === 'forceful' || !isTacticalSwap(x)),
  );
  saveAttack(ctx, msg, { ...attack, features: { ...features, effects: left } });
}

const isVexSpent = (ctx: CasterCtx, src: string): boolean => {
  const { active, combatants } = ctx.currentCombat();
  return active && !combatants.some((c) => c.marks?.some((m) => m.kind === 'vex' && m.src === src));
};

/** Taktischer Meister: Die eigene Beherrschung samt ihrer Marke weicht der gewählten. */
function swapMastery(
  ctx: CasterCtx,
  msg: Message,
  attack: AttackResult,
  effect: TacticalSwap,
): void {
  const { dc: _d, graze: _g, weapon: _w, ...features } = attack.features!;
  const effects = (features.effects ?? []).filter((x) => x === 'forceful');
  const next: AttackResult = {
    ...attack,
    features: { ...features, mastery: TACTICAL_SWAPS[effect], effects },
  };
  const own = MARKING[features.mastery ?? ''];
  const combat = ctx.currentCombat();
  const cleared = own ? dropMarksOf(combat, msg.id, own) : combat;
  if (cleared !== combat) ctx.commitCombat(cleared);
  saveAttack(ctx, msg, next);
  // Nur die neue Marke setzen: Die des Brutalen Hiebs stehen schon.
  const kind = MARKING[TACTICAL_SWAPS[effect]];
  if (kind) markHit(ctx, { ...msg, attack: next }, kind);
}

function markHit(ctx: CasterCtx, msg: Message, kind: MarkKind): void {
  const combat = ctx.currentCombat();
  const { features, targets } = msg.attack!;
  const target = getOne(ctx.db, 'tokens', toToken, targets[0]!.tokenId, ctx.advId);
  const hit = combat.active && target ? combatantFor(combat, target) : undefined;
  const by = hit && speakerCombatant({ ...ctx, combat, isGm: false }, features!.as);
  if (hit && by) ctx.commitCombat(addMark(combat, hit.id, { kind, by: by.id, src: msg.id }));
}
