import {
  addGrapple,
  grapplerOf,
  releaseGrapple,
  sizeRank,
  type AttackResult,
  type AttackTarget,
  type Character,
  type Combat,
  type Combatant,
  type HitCondition,
  type OnHitEffect,
  type QuickRoll,
  type Message,
  type Token,
} from '@vtt/shared';
import { applyFailedSaves, setTokenCondition, type ConditionCtx } from './conditions';
import { speakerCombatant } from './economy';
import { getOne, toToken } from './repo';

/** Folgen eines Treffers ohne Rettungswurf (Regeln: shared/hit-effect.ts) und Ende solcher Griffe. */

/** „Bis zum Ende seines nächsten Zugs“: Runden zählen am Zugbeginn herunter, das Ende braucht zwei. */
const TIMED_ROUNDS = 2;

const LOG: Readonly<Partial<Record<HitCondition | 'full', readonly [string, string]>>> = {
  prone: ['{target} wird umgestoßen (liegend).', 'logHitProne'],
  grappled: ['{name} packt {target}.', 'logGrappleOk'],
  full: ['{name} hält schon so viele, wie es geht, und packt {target} nicht.', 'logGripFull'],
  restrained: ['{target} ist festgesetzt.', 'logHitRestrained'],
  poisoned: ['{target} ist vergiftet.', 'logHitPoisoned'],
  frightened: ['{target} ist verängstigt.', 'logHitFrightened'],
  paralyzed: ['{target} ist gelähmt.', 'logHitParalyzed'],
  stunned: ['{target} ist betäubt.', 'logHitStunned'],
  charmed: ['{target} ist bezaubert.', 'logHitCharmed'],
  blinded: ['{target} ist blind.', 'logHitBlinded'],
};

function log(ctx: ConditionCtx, msg: Message, x: AttackTarget, what: HitCondition | 'full'): void {
  const entry = LOG[what];
  if (!entry) return;
  const params = { name: msg.characterName ?? '?', target: x.name };
  ctx.post({
    kind: 'system',
    text: entry[0].replace(/\{(\w+)\}/g, (_m, k: 'name' | 'target') => params[k]),
    i18n: { key: entry[1], params },
    roll: null,
    hidden: msg.hidden || !!x.secret,
    who: { name: msg.masked?.includes('speaker'), target: x.tokenId },
    about: x.tokenId,
    characterName: null,
    target: null,
  });
}

/** Griff eintragen: im Kampf mit SG und mitgehenden Zuständen, sonst nur der Zustand. */
function grip(
  combat: Combat,
  self: Combatant | undefined,
  t: Token,
  e: OnHitEffect,
  by: string,
): Combat {
  if (!self) return combat;
  const also = e.conditions.filter((c) => c !== 'grappled' && !t.conditions.includes(c));
  return addGrapple(
    releaseGrapple(combat, t.id),
    self.id,
    t.id,
    e.escapeDc ? { dc: e.escapeDc, also, ...(e.maxHeld ? { by } : {}) } : undefined,
  );
}

/** Hält dieser Angriff schon so viele Ziele, wie sein Werteblock erlaubt? */
function handsFull(combat: Combat, self: Combatant | undefined, by: string, e: OnHitEffect) {
  if (!self || !e.maxHeld || !e.conditions.includes('grappled')) return false;
  const holds = combat.combatants.find((c) => c.id === self.id)?.holds ?? {};
  return Object.values(holds).filter((h) => h.by === by).length >= e.maxHeld;
}

/** Folge, die der Bogen selbst für diesen Wurf nennt. */
export const sheetEffect = (
  c: Pick<Character, 'quickRolls'> | null | undefined,
  label: string | undefined,
): OnHitEffect | undefined => c?.quickRolls.find((q) => q.label === label)?.hitEffect;

/** Spieler ändern ihre Schnellwürfe, erfinden aber keine Folgen: Nur schon Vorhandenes bleibt. */
export function knownEffects(next: QuickRoll[], before: readonly QuickRoll[]): QuickRoll[] {
  return next.map(({ hitEffect, ...q }) => {
    const known = hitEffect && sheetEffect({ quickRolls: [...before] }, q.label);
    return known ? { ...q, hitEffect: known } : q;
  });
}

/** Was ein Treffer an wem bewirkt hat; nur im Speicher, für „doch daneben“ (Schild, Schutz). */
interface Struck {
  conditions: HitCondition[];
  /** Dabei entstandene befristete Effekte. */
  effects: string[];
}
const struck = new Map<string, Struck>();
const STRUCK_MAX = 500;
const struckKey = (messageId: string, tokenId: string) => `${messageId}:${tokenId}`;

function remember(messageId: string, tokenId: string, done: Struck): void {
  struck.set(struckKey(messageId, tokenId), done);
  const oldest = struck.keys().next().value;
  if (struck.size > STRUCK_MAX && oldest) struck.delete(oldest);
}

const entryOf = (combat: Combat, t: Token): Combatant | undefined =>
  combat.combatants.find((c) =>
    c.tokenId ? c.tokenId === t.id : !!c.characterId && c.characterId === t.characterId,
  );

/** Ziele, die der alte Stand traf und der neue nicht mehr. */
export const turnedMiss = (before: AttackResult, after: AttackResult | null): string[] =>
  before.targets
    .filter((x) => x.outcome === 'hit' || x.outcome === 'crit')
    .filter((x) => after?.targets.some((y) => y.tokenId === x.tokenId && y.outcome === 'miss'))
    .map((x) => x.tokenId);

/** Treffer wurde zum Fehlschlag: Folgen an diesen Zielen zurücknehmen. */
export function undoHitEffect(
  ctx: ConditionCtx,
  combat: Combat,
  messageId: string,
  tokenIds: readonly string[],
): Combat {
  return tokenIds.reduce((state, id) => {
    const key = struckKey(messageId, id);
    const done = struck.get(key);
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!done || !t) return state;
    struck.delete(key);
    const freed = done.conditions.includes('grappled') ? letGo(ctx, state, id) : state;
    for (const c of done.conditions) setTokenCondition(ctx, id, c, false);
    const own = entryOf(freed, t)?.id;
    return {
      ...freed,
      combatants: freed.combatants.map((c) =>
        c.id === own ? { ...c, effects: c.effects.filter((e) => !done.effects.includes(e.id)) } : c,
      ),
    };
  }, combat);
}

/** Getroffene Ziele bekommen die Folge; liefert den neuen Kampfstand (Aufrufer speichert). */
export function applyHitEffect(
  ctx: ConditionCtx,
  combat: Combat,
  msg: Message,
  as: string | null | undefined,
  effect: OnHitEffect,
): Combat {
  const self =
    combat.active && as ? speakerCombatant({ ...ctx, combat, isGm: true }, as) : undefined;
  const hit = (msg.attack?.targets ?? []).filter(
    (x) => x.outcome === 'hit' || x.outcome === 'crit',
  );
  return hit.reduce((state, x) => {
    const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    if (!t || (effect.maxSize && sizeRank(t.size) > sizeRank(effect.maxSize))) return state;
    const fresh = effect.conditions.filter((c) => !t.conditions.includes(c));
    // Wen schon jemand hält, den hält er weiter.
    if (effect.conditions.includes('grappled') && grapplerOf(state, t.id)) return state;
    if (handsFull(state, self, msg.text, effect)) {
      log(ctx, msg, x, 'full');
      return state;
    }
    for (const c of fresh) log(ctx, msg, x, c);
    if (!effect.until || effect.conditions.includes('grappled')) {
      for (const c of fresh) setTokenCondition(ctx, t.id, c, true);
      remember(msg.id, t.id, { conditions: fresh, effects: [] });
      return effect.conditions.includes('grappled')
        ? grip(state, self, t, effect, msg.text)
        : state;
    }
    const lasting = {
      rounds: TIMED_ROUNDS,
      ...(effect.until === 'source' && self ? { until: self.id } : {}),
    };
    const before = entryOf(state, t)?.effects ?? [];
    // Schon ohne Frist da (Krankheit, von der SL gesetzt): Das Ende der Folge nähme es sonst weg.
    const timed = effect.conditions.flatMap((c) =>
      c !== 'grappled' && (fresh.includes(c) || before.some((e) => e.condition === c)) ? [c] : [],
    );
    const next = timed.reduce(
      (s, condition) =>
        applyFailedSaves(ctx, s, { condition, ...lasting }, msg.hidden ? '?' : msg.text, [t.id]),
      state,
    );
    const old = new Set(before.map((e) => e.id));
    const effects = (entryOf(next, t)?.effects ?? []).map((e) => e.id).filter((e) => !old.has(e));
    remember(msg.id, t.id, { conditions: fresh, effects });
    return next;
  }, combat);
}

/** Griff lösen: „gepackt“ und was mit ihm kam, etwa „festgesetzt“. */
export function letGo(ctx: ConditionCtx, combat: Combat, tokenId: string): Combat {
  const also = grapplerOf(combat, tokenId)?.holds?.[tokenId]?.also ?? [];
  for (const c of ['grappled', ...also] as const) setTokenCondition(ctx, tokenId, c, false);
  return releaseGrapple(combat, tokenId);
}

/** Figur am Boden hält niemanden mehr; null = hielt niemanden. */
export function dropGrips(ctx: ConditionCtx, combat: Combat, holderId: string): Combat | null {
  const t = getOne(ctx.db, 'tokens', toToken, holderId, ctx.advId);
  const holder = combat.active
    ? speakerCombatant({ ...ctx, combat, isGm: true }, t?.id ?? holderId)
    : undefined;
  if (!holder?.grapples?.length) return null;
  return holder.grapples.reduce((state, id) => letGo(ctx, state, id), combat);
}
