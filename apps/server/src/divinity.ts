import {
  ABJURE_RANGE_M,
  TURN_RANGE_M,
  TURN_ROUNDS,
  abjureTargets,
  sparkDice,
  type Character,
  type ClientMessage,
  type SparkMode,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { channelDc, planChannel, postSave, unseen, type CasterCtx } from './casterFeatures';
import { throwDice } from './handDice';
import { planHeal } from './heal';
import { linkedTokens } from './hplink';
import { editionOf, getOne, toScene, toToken } from './repo';
import { metersBetween } from './reactionCore';
import { buffTargets } from './save';

/** Göttliche Macht 2024 (Regeln: shared/caster-features.ts): Göttlicher Funke, Feinde einschüchtern. */

type UseMessage = Extract<ClientMessage, { type: 'caster.use' }>;

/** Ausgewählte andere Figuren in Reichweite; ohne eigene Figur auf der Karte prüft niemand. */
function chosen(ctx: CasterCtx, c: Character, ids: readonly string[], range: number): Token[] {
  const mine = linkedTokens(ctx.db, ctx.advId, c.id);
  return buffTargets(ctx, ids).flatMap((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!t || t.characterId === c.id) return [];
    const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
    const near = mine.filter((m) => m.sceneId === t.sceneId);
    if (!scene || !near.length) return [t];
    const dist = metersBetween(scene);
    return near.some((m) => dist(m, t) <= range) ? [t] : [];
  });
}

const SPARK = ['Göttlicher Funke', 'Divine Spark'] as const;

function sparkHeal(
  ctx: CasterCtx,
  c: Character,
  { lang }: UseMessage,
  target: Token,
  dice: string,
): void {
  const text = SPARK[lang === 'en' ? 1 : 0];
  const heal = planHeal(ctx, c.id, text, { targetIds: [target.id] });
  if (!heal) throw new ActionError('sparkTarget', { n: TURN_RANGE_M });
  const pay = planChannel(ctx, c, lang);
  const roll = throwDice(ctx.hand, dice, ctx.rng, c.name);
  pay();
  ctx.send({
    kind: 'roll',
    text,
    i18n: { key: 'divineSpark', params: {} },
    roll,
    heal,
    hidden: unseen(ctx, c),
    characterName: c.name,
    who: { speaker: c.id },
    sceneId: ctx.activeSceneId,
    about: [target.id],
    target: null,
  });
}

function sparkHarm(
  ctx: CasterCtx,
  c: Character,
  { lang }: UseMessage,
  target: Token,
  damage: string,
  damageType: Exclude<SparkMode, 'heal'>,
): void {
  postSave(ctx, c, {
    text: SPARK[lang === 'en' ? 1 : 0],
    i18n: { key: 'divineSpark', params: {} },
    hidden: unseen(ctx, c),
    targetIds: [target.id],
    ability: 'con',
    dc: channelDc(c, 'wis'),
    damage,
    damageType,
    half: true,
    magic: true,
    pay: planChannel(ctx, c, lang),
  });
}

/** Göttlicher Funke: eine andere Figur heilen oder zur Rettung auf Konstitution zwingen. */
export function divineSpark(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  const dice = sparkDice(editionOf(ctx), c);
  if (!dice) throw new ActionError('featureMissing');
  const [target, more] = chosen(ctx, c, msg.targetIds ?? [], TURN_RANGE_M);
  if (!target || more) throw new ActionError('sparkTarget', { n: TURN_RANGE_M });
  const mode = msg.spark ?? 'heal';
  if (mode === 'heal') sparkHeal(ctx, c, msg, target, dice);
  else sparkHarm(ctx, c, msg, target, dice, mode);
}

/** Feinde einschüchtern: verängstigt bis Schaden kommt, im Zug nur eines von dreien. */
export function abjureFoes(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  const max = abjureTargets(editionOf(ctx), c);
  if (!max) throw new ActionError('featureMissing');
  const wanted = [...new Set(msg.targetIds)];
  const targets = chosen(ctx, c, wanted, ABJURE_RANGE_M);
  if (!targets.length || targets.length < wanted.length || targets.length > max)
    throw new ActionError('abjureTarget', { max, n: ABJURE_RANGE_M });
  postSave(ctx, c, {
    text: msg.lang === 'en' ? 'Abjure Foes' : 'Feinde einschüchtern',
    i18n: { key: 'abjureFoes', params: {} },
    hidden: unseen(ctx, c),
    targetIds: targets.map((t) => t.id),
    ability: 'wis',
    dc: channelDc(c, 'cha'),
    condition: 'frightened',
    rounds: TURN_ROUNDS,
    fragile: true,
    daze: true,
    magic: true,
    pay: planChannel(ctx, c, msg.lang),
  });
}
