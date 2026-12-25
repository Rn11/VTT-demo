import {
  EFFECTS_PER_TOKEN,
  EFFECT_TEMPLATES_MAX,
  ageEffects,
  checkRoll,
  combineAdvantage,
  effectExpression,
  effectSources,
  effectTarget,
  effectTens,
  rollDice,
  saveAbilityOf,
  sheetRollKind,
  checkField,
  turnMembers,
  type Advantage,
  type Character,
  type CheckRoll,
  type RollResult,
  type ClientMessage,
  type Combat,
  type Combatant,
  type DamageType,
  type EffectRoll,
  type EffectTemplate,
  type Rng,
  type Token,
  type TokenEffect,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { newId, type Db } from './db';
import { linkedTokens } from './hplink';
import { editionOf, getAdventure, getOne, toCharacter, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { traitEdge } from './traits';

/**
 * Eigene Effekte der SL auf dem Server (shared/effects.ts): an Figuren speichern (`tokens.effects`),
 * in Würfe einrechnen, zu Beginn des eigenen Zugs wirken und an dessen Ende altern lassen, Vorlagen verwalten.
 */

export type EffectMessage = Extract<ClientMessage, { type: `effect.${string}` }>;

interface DbCtx {
  db: Db;
  advId: string;
}

/** Gehört der Bogen der Figur einem Spieler? */
const isPerson = (ctx: DbCtx, t: Token): boolean =>
  !!t.characterId &&
  !!getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)?.ownerPlayerId;

/**
 * Figuren, deren Effekte für einen Sprecher zählen. Spielercharaktere sind ein und dieselbe Person,
 * auch mit Figuren auf mehreren Szenen; gleichartige NSC teilen sich nur den Bogen.
 */
function figuresOf(ctx: DbCtx, id: string): Token[] {
  const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  if (!tok) return linkedTokens(ctx.db, ctx.advId, id);
  return isPerson(ctx, tok) ? linkedTokens(ctx.db, ctx.advId, tok.characterId!) : [tok];
}

/**
 * Effekte eines Sprechers (Figur oder Bogen), jeder einmal. Handelt nur der Bogen gleichartiger NSC,
 * zählt, was alle seine Figuren tragen: Welche gemeint ist, weiß der Tisch nicht.
 */
export function effectsOf(ctx: DbCtx, id: string | null | undefined): TokenEffect[] {
  if (!id) return [];
  const figures = figuresOf(ctx, id);
  const all = new Map(figures.flatMap((t) => t.effects ?? []).map((e) => [e.id, e]));
  if (!all.size) return [];
  const list = [...all.values()];
  if (figures.length < 2 || isPerson(ctx, figures[0]!)) return list;
  return list.filter((e) => figures.every((t) => t.effects?.some((x) => x.id === e.id)));
}

/** W20-Ausdruck eines Sprechers samt seinen Effekten. */
export const withEffects = (
  ctx: DbCtx,
  id: string | null | undefined,
  roll: EffectRoll,
  expression: string,
): string => effectExpression(expression, effectsOf(ctx, id), roll);

/** Probe vom Bogen (shared/check.ts) samt Effekten. */
export function checkWithEffects(
  ctx: DbCtx,
  c: Character,
  field: string,
  mode: Advantage = 'normal',
  tens = 0,
  /** Figur, die würfelt; sonst zählen alle des Bogens. */
  as: string = c.id,
  /** Waffenwurf in Prozentsystemen: Es zählen die Folgen für Angriffe. */
  attack = false,
): (CheckRoll & { note: (roll: RollResult) => RollResult }) | null {
  const fx = effectsOf(ctx, as);
  const info = checkField(c.templateId, field);
  const kind = (info && sheetRollKind(info)) === 'save' ? 'save' : 'check';
  const percentRoll = attack ? 'attack' : 'check';
  const trait = traitEdge(
    ctx,
    as,
    kind === 'save'
      ? { kind, ability: saveAbilityOf(field) ?? undefined }
      : { kind: 'check', field },
  );
  const edge = combineAdvantage(mode, [...effectSources(fx, kind), ...trait.sources]);
  const extra = effectTens(c.templateId, field, tens, fx, percentRoll);
  const plan = checkRoll(editionOf(ctx), c, field, edge, extra);
  if (!plan) return null;
  if (plan.target !== null)
    return {
      ...plan,
      target: effectTarget(c.templateId, field, plan.target, fx, percentRoll),
      note: trait.note,
    };
  // Vorteil steckt schon im Ausdruck: nur noch der Bonus.
  const bonus = fx.map((e) => e.mods[kind] ?? '').join('');
  return { ...plan, expression: trait.lucky(plan.expression + bonus), note: trait.note };
}

function write(ctx: ConditionCtx, tok: Token, effects: readonly TokenEffect[]): void {
  ctx.db.prepare('UPDATE tokens SET effects = ? WHERE id = ?').run(JSON.stringify(effects), tok.id);
  const { effects: _old, ...rest } = tok;
  ctx.rooms.broadcastEntity(
    ctx.advId,
    'token',
    effects.length ? { ...rest, effects: [...effects] } : rest,
  );
}

const isSecret = (ctx: ConditionCtx, tok: Token, effect: TokenEffect): boolean =>
  !!effect.hidden || ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: tok.id });

function announceEnd(ctx: ConditionCtx, tok: Token, effect: TokenEffect): void {
  ctx.post({
    kind: 'system',
    text: `Effekt „${effect.name}“ auf ${tok.name} endet.`,
    i18n: { key: 'logEffectEnded', params: { effect: effect.name, name: tok.name } },
    roll: null,
    hidden: isSecret(ctx, tok, effect),
    about: tok.id,
    who: { name: tok.id },
    characterName: null,
    target: null,
  });
}

/** Effekte der Figuren altern lassen; ein Ende je Effekt einmal melden. */
function age(ctx: ConditionCtx, tokens: readonly Token[], rounds: number): void {
  const told = new Set<string>();
  for (const tok of tokens) {
    if (!tok.effects?.some((e) => e.rounds !== null)) continue;
    const { effects, expired } = ageEffects(tok.effects, rounds);
    write(ctx, tok, effects);
    for (const e of expired.filter((x) => !told.has(x.id))) {
      told.add(e.id);
      announceEnd(ctx, tok, e);
    }
  }
}

/** Spielzeit vergeht (außerhalb des Kampfs): Nur die Dauer läuft ab, Rundenschaden zählt nicht nach. */
export function elapseEffects(ctx: ConditionCtx, rounds: number): void {
  const rows = ctx.db
    .prepare("SELECT * FROM tokens WHERE adventure_id = ? AND effects <> '[]'")
    .all(ctx.advId) as Record<string, unknown>[];
  age(ctx, rows.map(toToken), rounds);
}

export interface TurnEffectCtx extends ConditionCtx {
  rng: Rng;
  /** TP ändern wie von Hand (Abwehr, Konzentration, Todesrettung). */
  changeHp: (tokenId: string, delta: number, type: DamageType | undefined) => void;
}

/** Schaden bzw. Heilung eines Effekts würfeln und anwenden. */
function strike(ctx: TurnEffectCtx, tok: Token, effect: TokenEffect): void {
  const { turn } = effect.mods;
  if (!turn) return;
  const now = getOne(ctx.db, 'tokens', toToken, tok.id, ctx.advId);
  if (!now || now.hp === null || now.conditions.includes('dead')) return;
  const heals = turn.kind === 'heal';
  if (heals && now.hpMax !== null && now.hp >= now.hpMax) return;
  // Würfe verrieten sonst die Lebenspunkte eines Gegners.
  const veiled = tok.ownerPlayerId === null && !tok.hpVisible;
  const roll = rollDice(turn.roll, ctx.rng);
  ctx.post({
    kind: 'roll',
    text: `${effect.name}: ${heals ? 'Heilung' : 'Schaden'} für ${tok.name}`,
    i18n: {
      key: heals ? 'logEffectHeal' : 'logEffectDamage',
      params: { effect: effect.name, name: tok.name },
    },
    roll,
    hidden: veiled || isSecret(ctx, tok, effect),
    about: tok.id,
    who: { name: tok.id },
    characterName: null,
    target: null,
  });
  if (roll.total > 0) ctx.changeHp(tok.id, heals ? roll.total : -roll.total, turn.damageType);
}

const figureOf = (ctx: DbCtx, c: Combatant): Token[] => {
  const id = c.tokenId ?? c.characterId;
  return id ? figuresOf(ctx, id) : [];
};

/** Zugende: Bei denen, die gerade am Zug waren, ist eine Runde um. */
export function endTurnEffects(ctx: ConditionCtx, unit: readonly Combatant[]): void {
  const tokens = new Map(unit.flatMap((c) => figureOf(ctx, c)).map((t) => [t.id, t]));
  age(ctx, [...tokens.values()], 1);
}

/** Zugbeginn: Schaden und Heilung der Handelnden, jeder Effekt je Figur einmal. */
export function turnEffects(ctx: TurnEffectCtx, combat: Combat): void {
  if (!combat.active) return;
  const done = new Set<string>();
  for (const c of turnMembers(combat)) {
    const tokens = figureOf(ctx, c).filter((t) => t.effects?.length && !done.has(t.id));
    // Dieselbe Figur kann doppelt eingetragen sein, derselbe Effekt an zwei Figuren eines Bogens hängen.
    const struck = new Set<string>();
    for (const tok of tokens) {
      done.add(tok.id);
      for (const e of tok.effects ?? []) {
        if (struck.has(e.id)) continue;
        struck.add(e.id);
        strike(ctx, tok, e);
      }
    }
  }
}

function saveTemplates(
  { db, rooms, advId }: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>,
  list: EffectTemplate[],
): void {
  db.prepare('UPDATE adventures SET effect_templates = ? WHERE id = ?').run(
    JSON.stringify(list),
    advId,
  );
  rooms.sendEffectTemplates(advId, list);
}

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Nachrichten `effect.*`: nur die SL. */
export function handleEffect(
  ctx: ConditionCtx & { viewer: Viewer; rooms: Rooms },
  msg: EffectMessage,
): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const tokenOf = (id: string): Token => {
    const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!tok) throw new ActionError('notFound', { what: 'token' });
    return tok;
  };
  const templates = () => getAdventure(ctx.db, ctx.advId)?.effectTemplates ?? [];
  switch (msg.type) {
    case 'effect.add': {
      const { type: _t, tokenIds, ...rest } = msg;
      const tokens = [...new Set(tokenIds)].map(tokenOf);
      if (tokens.some((t) => (t.effects?.length ?? 0) >= EFFECTS_PER_TOKEN))
        throw new ActionError('tooManyEffects');
      const effect: TokenEffect = { id: newId(), ...rest };
      for (const tok of tokens) write(ctx, tok, [...(tok.effects ?? []), effect]);
      return;
    }
    case 'effect.remove': {
      // Auch von den Figuren desselben Charakters auf anderen Szenen, sonst rechnete er weiter mit.
      for (const tok of figuresOf(ctx, tokenOf(msg.tokenId).id)) {
        const kept = (tok.effects ?? []).filter((e) => e.id !== msg.effectId);
        if (kept.length !== (tok.effects ?? []).length) write(ctx, tok, kept);
      }
      return;
    }
    case 'effect.template.save': {
      const { type: _t, ...rest } = msg;
      const list = templates();
      const old = list.find((x) => sameName(x.name, rest.name));
      if (!old && list.length >= EFFECT_TEMPLATES_MAX)
        throw new ActionError('tooManyEffectTemplates');
      const next = { id: old?.id ?? newId(), ...rest };
      saveTemplates(ctx, old ? list.map((x) => (x === old ? next : x)) : [...list, next]);
      return;
    }
    case 'effect.template.remove':
      saveTemplates(
        ctx,
        templates().filter((x) => x.id !== msg.id),
      );
      return;
  }
}
