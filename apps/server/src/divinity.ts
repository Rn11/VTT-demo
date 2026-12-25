import {
  ABJURE_RANGE_M,
  hasDivineSense,
  SENSE_RANGE_M,
  sensedKind,
  type SensedKind,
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
import { editionOf, getOne, toCharacter, toScene, toToken } from './repo';
import { say } from './classFeatures';
import { nameFor } from './knowledge';
import { sceneTokens, visibilityContext, visibleEntity, type Viewer } from './visibility';
import { metersBetween } from './reactionCore';
import { buffTargets } from './save';

/** Göttliche Macht 2024 (Regeln: shared/caster-features.ts): Göttlicher Funke, Feinde einschüchtern, Göttliches Gespür. */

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

const KIND_NAME: Record<SensedKind, readonly [de: string, en: string]> = {
  celestial: ['himmlisch', 'celestial'],
  fiend: ['Unhold', 'fiend'],
  undead: ['untot', 'undead'],
};

interface Sensed {
  token: Token;
  kind: SensedKind;
  dist: number;
}

/** Himmlische, Unholde und Untote im Umkreis der eigenen Figuren, die nächsten zuerst. */
function sensedNear(ctx: CasterCtx, c: Character): (Sensed & { seen: boolean })[] {
  const own = c.ownerPlayerId;
  // Was der Spieler sieht, nicht was die auslösende Spielleitung sieht.
  const viewer: Viewer = own ? { role: 'player', playerId: own, name: '' } : ctx.viewer;
  return linkedTokens(ctx.db, ctx.advId, c.id).flatMap((me) => {
    const scene = getOne(ctx.db, 'scenes', toScene, me.sceneId, ctx.advId);
    if (!scene || (ctx.activeSceneId && me.sceneId !== ctx.activeSceneId)) return [];
    const all = sceneTokens(ctx.db, ctx.advId, scene);
    const vis = visibilityContext(scene.id, scene, () => all);
    return all
      .flatMap((token) => {
        if (token.characterId === c.id || !token.characterId) return [];
        const sheet = getOne(ctx.db, 'characters', toCharacter, token.characterId, ctx.advId);
        const kind = sensedKind(sheet);
        const dist = metersBetween(scene)(me, token);
        if (!kind || dist > SENSE_RANGE_M || token.conditions.includes('dead')) return [];
        return [{ token, kind, dist, seen: !!visibleEntity(viewer, 'token', token, vis) }];
      })
      .sort((a, b) => a.dist - b.dist);
  });
}

/**
 * Göttliches Gespür: Der Spieler liest, was er sieht und spürt; was verborgen ist, erfährt nur die
 * Spielleitung. Der Schlusssatz steht immer da, sonst verriete er, dass etwas verborgen ist.
 */
export function divineSense(ctx: CasterCtx, c: Character, msg: UseMessage): void {
  if (!hasDivineSense(editionOf(ctx), c)) throw new ActionError('featureMissing');
  planChannel(ctx, c, msg.lang, 'bonus')();
  say(ctx, c, `${c.name}: Göttliches Gespür.`, 'logDivineSense', { name: c.name });
  const near = sensedNear(ctx, c);
  const lang = msg.lang === 'en' ? 1 : 0;
  const owner = c.ownerPlayerId;
  const reader: Viewer = owner ? { role: 'player', playerId: owner, name: '' } : ctx.viewer;
  const line = (viewer: Viewer) => (x: Sensed) =>
    `${nameFor(viewer, x.token)} (${KIND_NAME[x.kind][lang]}, ${x.dist} m)`;
  const note = (list: string, key: string, text: string, to: string | null) =>
    ctx.send(
      {
        kind: 'system',
        text,
        i18n: { key, params: { list } },
        roll: null,
        hidden: to === null,
        ...(to ? { whisperTo: [to] } : {}),
        characterName: null,
        target: null,
      },
      true,
    );
  const nothing = ['nichts', 'nothing'][lang]!;
  const seen =
    near
      .filter((x) => x.seen)
      .map(line(reader))
      .join(', ') || nothing;
  note(
    seen,
    'logSensed',
    `Du spürst: ${seen}. Verborgenes und geweihte oder entweihte Orte nennt dir die Spielleitung.`,
    owner,
  );
  const hidden = near.filter((x) => !x.seen);
  if (owner && hidden.length) {
    const list = hidden.map(line({ role: 'gm', gmId: '', name: '' })).join(', ');
    note(list, 'logSensedHidden', `Göttliches Gespür, für Spieler verborgen: ${list}.`, null);
  }
}
