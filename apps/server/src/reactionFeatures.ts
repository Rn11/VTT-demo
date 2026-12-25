import {
  CUT_RANGE_M,
  attackD20,
  canRedirect,
  changePool,
  cutDice,
  deflectDice,
  deflectable,
  ignoresWords,
  parryBonus,
  partsTotal,
  redirectOf,
  spendBardic,
  subtractRoll,
  targetParts,
  THROWN_BACK,
  adjacent,
  bestView,
  type AttackResult,
  type AttackTarget,
  type DamageCut,
  type ReactionOffer,
  type ReactionSpell,
  type Rng,
  type RollResult,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { attacker, playerSide } from './attack';
import { writeSheet } from './bardic';
import { postSave } from './casterFeatures';
import { throwDice } from './handDice';
import {
  expired,
  metersBetween,
  notice,
  offer,
  postRoll,
  reactor,
  reactorName,
  sees,
  sheetOf,
  storeAttack,
  withoutToken,
  type Applied,
  type CastCtx,
  type CastRequest,
  type ReactionCtx,
} from './reactionCore';
import { editionOf, getOne, toScene, toToken } from './repo';
import { fixedDamage } from './appliedDamage';
import { isSpellAttack } from './traits';
import { sceneTokens, visibilityContext, visibleEntity } from './visibility';

/**
 * Reaktionen aus Merkmalen am Treffer (D&D 5e): Unglaubliches Ausweichen, Parieren, Geschosse
 * abwehren bzw. Angriffe umleiten, Schneidende Worte. Regeln: shared/reaction-features.ts. Wer den
 * Angreifer nicht sieht, bekommt kein Angebot; so verrät keines einen verborgenen Gegner.
 */

/** Ein Angriff, auf den man reagieren kann. */
export interface Strike {
  attack: AttackResult;
  roll: RollResult;
  /** Verdeckter Wurf der SL: Spieler erfahren nichts davon. */
  hidden: boolean;
  /** Name des Angriffs (Zauber lassen sich 2014 nicht abwehren). */
  label: string;
}

const struck = (x: AttackTarget): boolean => x.outcome !== 'miss';

/** Kritisch ohne natürliche 20 (gelähmtes Ziel) kann noch verfehlen. */
const mayFail = (x: AttackTarget, roll: RollResult): boolean =>
  x.ac !== null && (x.outcome === 'hit' || (x.outcome === 'crit' && attackD20(roll) !== 20));

interface Field {
  scene: Scene;
  tokens: Token[];
  foe: ReturnType<typeof attacker>;
}

function fieldOf(ctx: ReactionCtx, tokenId: string, as: string | null | undefined): Field | null {
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  const scene = t && getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  if (!scene) return null;
  return { scene, tokens: sceneTokens(ctx.db, ctx.advId, scene), foe: attacker(ctx, scene, as) };
}

/** Was der Getroffene selbst tun kann. */
function ownOffers(ctx: ReactionCtx, s: Strike, x: AttackTarget, f: Field, spell: boolean) {
  const t = f.tokens.find((y) => y.id === x.tokenId);
  if (!t || f.foe.tokens.some((y) => y.id === t.id)) return [];
  const may = (kind: ReactionSpell) => {
    const sheet = reactor(ctx, t, kind);
    return sheet && !(s.hidden && sheet.ownerPlayerId) ? sheet : null;
  };
  const seen = (sheet: NonNullable<ReturnType<typeof may>>) =>
    f.foe.tokens.length > 0 && sees(ctx, f.scene, f.tokens, t, sheet, f.foe.tokens);
  const out: ReactionOffer[] = [];
  const parry = may('parry');
  if (
    parry &&
    x.outcome === 'hit' &&
    x.ac !== null &&
    s.attack.kind !== 'ranged' &&
    s.roll.total < x.ac + (parryBonus(parry) ?? 0) &&
    seen(parry)
  )
    out.push(offer(ctx, 'parry', t, parry));
  if (!s.attack.damage) return out;
  const dodge = may('dodge');
  if (dodge && seen(dodge)) out.push(offer(ctx, 'dodge', t, dodge));
  const deflect = may('deflect');
  if (deflect && deflectable(editionOf(ctx), deflect, s.attack, spell))
    out.push(offer(ctx, 'deflect', t, deflect));
  return out;
}

/** Barden auf der Seite der Getroffenen, die den Angreifer in 18 m sehen. */
function cutOffers(ctx: ReactionCtx, s: Strike, f: Field): ReactionOffer[] {
  // Von einem verborgenen Ziel wissen nur die SL und sein Spieler.
  const open = s.attack.targets.filter((x) => struck(x) && !x.secret);
  const target = f.tokens.find((t) => t.id === open[0]?.tokenId);
  if (!target || !f.foe.tokens.length) return [];
  const side = playerSide(ctx, target);
  if (f.foe.players === side) return [];
  const kinds: ReactionSpell[] = [
    ...(open.some((x) => mayFail(x, s.roll)) && attackD20(s.roll) !== null
      ? ['cutAttack' as const]
      : []),
    ...(s.attack.damage ? ['cutDamage' as const] : []),
  ];
  const dist = metersBetween(f.scene);
  const sheets = new Set<string>();
  return f.tokens.flatMap((t) => {
    if (!kinds.length || f.foe.tokens.some((y) => y.id === t.id)) return [];
    if (playerSide(ctx, t) !== side) return [];
    const sheet = reactor(ctx, t, 'cutDamage');
    if (!sheet || sheets.has(sheet.id) || (s.hidden && sheet.ownerPlayerId)) return [];
    if (Math.min(...f.foe.tokens.map((y) => dist(t, y))) > CUT_RANGE_M) return [];
    if (!sees(ctx, f.scene, f.tokens, t, sheet, f.foe.tokens)) return [];
    sheets.add(sheet.id);
    return kinds.map((kind) => offer(ctx, kind, t, sheet));
  });
}

/** Angebote aus Merkmalen für einen Treffer. */
export function featureOffers(
  ctx: ReactionCtx,
  s: Strike,
  as: string | null | undefined,
): ReactionOffer[] {
  const hits = s.attack.targets.filter(struck);
  const field = ctx.combat.active && hits[0] ? fieldOf(ctx, hits[0].tokenId, as) : null;
  if (!field) return [];
  const spell = isSpellAttack(ctx, as, s.label);
  return [...hits.flatMap((x) => ownOffers(ctx, s, x, field, spell)), ...cutOffers(ctx, s, field)];
}

// ---- Ausführen ----

type FeatureReaction = 'dodge' | 'parry' | 'deflect' | 'cutAttack' | 'cutDamage';

const addCut = (x: AttackTarget, add: DamageCut): AttackTarget => ({
  ...x,
  cut: { ...x.cut, ...add, ...(add.less ? { less: (x.cut?.less ?? 0) + add.less } : {}) },
});

/** Geänderten Angriff speichern: Verfehlt er alle, verfallen Schaden und Angebote. */
function settle(
  ctx: CastCtx,
  a: Applied,
  targets: AttackTarget[],
  more: { roll?: RollResult; offers?: ReactionOffer[] } = {},
): void {
  const attack = a.msg.attack!;
  const hit = targets.some(struck);
  const missed = new Set(targets.filter((x) => !struck(x)).map((x) => x.tokenId));
  const left = withoutToken(a.reactions, a.tok.id).filter((o) => !missed.has(o.tokenId));
  if (more.roll)
    ctx.db
      .prepare('UPDATE messages SET roll = ? WHERE id = ?')
      .run(JSON.stringify(more.roll), a.msg.id);
  const next = {
    ...attack,
    targets,
    crit: targets.some((x) => x.outcome === 'crit'),
    damage: hit ? attack.damage : null,
  };
  storeAttack(
    ctx,
    {
      ...a.msg,
      ...(more.roll ? { roll: more.roll } : {}),
      attack: next,
      reactions: { ...a.reactions, offers: hit ? [...left, ...(more.offers ?? [])] : [] },
    },
    attack,
  );
}

const say = (ctx: CastCtx, a: Applied, key: string, text: string, params = {}): void => {
  const name = reactorName(a.tok);
  const own = { name, ...params };
  ctx.post(notice(`${name}: ${text}`, key, own, a.msg.hidden, a.tok.id));
};

/** Eigener Treffer, dessen Schaden noch offen ist. */
function ownHit(ctx: CastCtx, a: Applied): AttackTarget {
  const x = a.msg.attack?.targets.find((y) => y.tokenId === a.tok.id);
  if (!x || !struck(x)) return expired();
  if (fixedDamage(ctx, a.msg.id, a.tok.id).length) throw new ActionError('featureDamage');
  return x;
}

const replace = (a: Applied, next: AttackTarget): AttackTarget[] =>
  a.msg.attack!.targets.map((x) => (x.tokenId === next.tokenId ? next : x));

function dodge(ctx: CastCtx, a: Applied): void {
  const x = ownHit(ctx, a);
  ctx.commitCombat(a.spent);
  settle(ctx, a, replace(a, addCut(x, { half: true })));
  say(ctx, a, 'logUncannyDodge', 'Unglaubliches Ausweichen, nur halber Schaden.');
}

function parry(ctx: CastCtx, a: Applied): void {
  const x = ownHit(ctx, a);
  const n = parryBonus(a.sheet);
  if (!n || x.ac === null || x.outcome !== 'hit') return expired();
  const ac = x.ac + n;
  const miss = (a.msg.roll?.total ?? 0) < ac;
  ctx.commitCombat(a.spent);
  settle(ctx, a, replace(a, { ...x, ac, parried: n, ...(miss ? { outcome: 'miss' } : {}) }));
  if (miss) say(ctx, a, 'logParryMiss', 'pariert, der Angriff verfehlt.');
  else say(ctx, a, 'logParryHit', 'pariert, der Angriff trifft trotzdem.');
}

function deflect(ctx: CastCtx, a: Applied, rng: Rng): void {
  const x = ownHit(ctx, a);
  const attack = a.msg.attack!;
  const roll = throwDice(ctx.hand, deflectDice(a.sheet), rng, a.sheet.name);
  const next = addCut(x, { less: Math.max(0, roll.total) });
  const none = partsTotal(targetParts(attack, next)) === 0;
  ctx.commitCombat(a.spent);
  const back = none && canRedirect(a.sheet) ? [offer(ctx, 'redirect', a.tok, a.sheet)] : [];
  settle(ctx, a, replace(a, next), { offers: back });
  postRoll(ctx, a, 'Angriff abwehren', { key: 'logDeflectRoll', params: {} }, roll);
  if (none) say(ctx, a, 'logDeflectAll', 'wehrt den Angriff ab, kein Schaden.');
  else
    say(ctx, a, 'logDeflect', `wehrt ab, ${roll.total} Schaden weniger.`, { n: `${roll.total}` });
}

/** Schneidende Worte: Würfel vom Angriffs- oder Schadenswurf abziehen; kostet auch ohne Wirkung. */
function cutWords(ctx: CastCtx, a: Applied, kind: 'cutAttack' | 'cutDamage', rng: Rng): void {
  const { attack, roll } = a.msg;
  if (!attack || !roll || !attack.targets.some(struck)) return expired();
  if (fixedDamage(ctx, a.msg.id).length) throw new ActionError('featureDamage');
  const die = throwDice(ctx.hand, cutDice(a.sheet), rng, a.sheet.name);
  ctx.commitCombat(a.spent);
  writeSheet(ctx.cond, a.sheet, { items: spendBardic(a.sheet.items) });
  postRoll(ctx, a, 'Schneidende Worte', { key: 'logCutRoll', params: {} }, die);
  const foe = a.reactions.caster ? sheetOf(ctx, a.reactions.caster) : null;
  if (ignoresWords(editionOf(ctx), foe)) {
    settle(ctx, a, attack.targets);
    return say(ctx, a, 'logCutNothing', 'Schneidende Worte bleiben ohne Wirkung.');
  }
  const n = { n: `${die.total}` };
  if (kind === 'cutDamage') {
    const less = attack.targets.map((x) => (struck(x) ? addCut(x, { less: die.total }) : x));
    settle(ctx, a, less);
    return say(ctx, a, 'logCutDamage', `Schneidende Worte, ${die.total} Schaden weniger.`, n);
  }
  const lower = subtractRoll(roll, die);
  const targets = attack.targets.map((x) =>
    mayFail(x, roll) && lower.total < x.ac! ? { ...x, outcome: 'miss' as const } : x,
  );
  const missed = !targets.some(struck);
  settle(ctx, a, targets, { roll: lower });
  if (missed) say(ctx, a, 'logCutMiss', 'Schneidende Worte, der Angriff verfehlt.', n);
  else say(ctx, a, 'logCutHit', 'Schneidende Worte, der Angriff trifft trotzdem.', n);
}

export function applyFeature(ctx: CastCtx, a: Applied, kind: FeatureReaction, rng: Rng): void {
  if (kind === 'dodge') return dodge(ctx, a);
  if (kind === 'parry') return parry(ctx, a);
  if (kind === 'deflect') return deflect(ctx, a, rng);
  return cutWords(ctx, a, kind, rng);
}

// ---- Zurückwerfen ----

/** Ziel der Umleitung (2024): sichtbar, direkt daneben (Nahkampf) oder in 18 m (Fernkampf). */
function requireRedirectTarget(ctx: CastCtx, a: Applied, targetId: string): void {
  const f = fieldOf(ctx, a.tok.id, null);
  const target = f?.tokens.find((t) => t.id === targetId);
  const ranged = a.msg.attack?.kind === 'ranged';
  const vis = f && visibilityContext(f.scene.id, f.scene, () => f.tokens);
  // Unsichtbare Ziele antworten wie zu weit entfernte, sonst ließe sich ihr Platz erfragen.
  const near =
    !!f &&
    !!vis &&
    !!target &&
    visibleEntity(ctx.viewer, 'token', target, vis) !== null &&
    (ranged
      ? metersBetween(f.scene)(a.tok, target) <= THROWN_BACK.long
      : adjacent(a.tok, target, f.scene.gridSize));
  if (!near || bestView(f.scene, f.tokens, [a.tok], [target]) === 'none')
    throw new ActionError('redirectTarget', { reach: ranged ? THROWN_BACK.long : 1.5 });
}

/** Auf 0 gesenkt: Für 1 Ki fliegt der Angriff auf ein anderes Ziel. Gehört zur selben Reaktion. */
export function redirect(ctx: CastCtx, a: Applied, req: CastRequest): void {
  const { targetId } = req;
  const attack = a.msg.attack;
  if (!attack) return expired();
  if (!targetId || targetId === a.tok.id) throw new ActionError('redirectPick');
  const lang = req.lang ?? 'de';
  const strikes = ctx.strikes();
  const back = redirectOf(editionOf(ctx), a.sheet);
  const { damageType } = attack;
  const text = lang === 'en' ? 'Redirected attack' : 'Umgeleiteter Angriff';
  const pay = () => {
    writeSheet(ctx.cond, a.sheet, { items: changePool(a.sheet, 'ki', -1, lang) });
    settle(ctx, a, attack.targets);
  };
  if (back.dc !== undefined) {
    requireRedirectTarget(ctx, a, targetId);
    return postSave(strikes, a.sheet, {
      text,
      i18n: { key: 'redirectSave', params: {} },
      hidden: a.msg.hidden,
      targetIds: [targetId],
      ability: 'dex',
      dc: back.dc,
      damage: back.damage,
      ...(damageType ? { damageType } : {}),
      pay,
    });
  }
  const throwBack = {
    type: 'dice.roll' as const,
    as: a.sheet.id,
    label: text,
    expression: back.attack!,
    ...(a.msg.hidden ? { hidden: true } : {}),
    attack: {
      targetIds: [targetId],
      damage: back.damage,
      range: THROWN_BACK,
      ...(damageType ? { damageType } : {}),
    },
  };
  // Prüft Ziel und Reichweite und fragt nach echten Würfeln, bevor etwas bezahlt ist.
  strikes.tryAttack(throwBack);
  pay();
  strikes.attack(throwBack);
}
