import {
  MINUTE,
  advanceCrawl,
  crawlCurrent,
  crawlRulesOf,
  encounterDue,
  pruneCrawl,
  reorderCrawl,
  rollDice,
  type ClientMessage,
  type CrawlRules,
  type CrawlState,
  type Rng,
  type Scene,
  type Token,
  INITIATIVE_LABEL,
} from '@vtt/shared';
import { ActionError } from './actions';
import { initiativeExpression } from './combat';
import type { ConditionCtx } from './conditions';
import { getAdventure, getOne, toCharacter, toScene, toToken } from './repo';
import { passTime, rewindTime, type ClockStep } from './rewind';
import type { Conn } from './rooms';
import { drawableTable } from './tables';
import { owns } from './standIn';
import type { Viewer } from './visibility';

/**
 * Erkundungsrunden (shared/crawl.ts): Stand in `adventures.crawl`, Einstellungen je Szene in
 * `scenes.crawl`. Spieler beenden nur den eigenen Zug, alles andere macht die SL.
 */

export type CrawlMessage = Extract<ClientMessage, { type: `crawl.${string}` }>;

/** `post` spricht als Spielleitung: Den Rundenwechsel kann auch ein Spieler auslösen. */
export interface CrawlCtx extends ConditionCtx {
  viewer: Conn['viewer'];
  inCombat: boolean;
  rng: Rng;
  /** Tabelle würfeln: Der Vorschlag geht nur an die Spielleitung. */
  rollTable(id: string): void;
}

const PERCENT = 100;

/** Letzter Rundenwechsel je Abenteuer, damit „Zurück“ auch die Uhr mitnimmt (nur im Speicher). */
const lastWrap = new Map<string, { before: CrawlState; clock: ClockStep | null }>();

const tokenOf = (ctx: CrawlCtx, id: string): Token | null =>
  getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? null;

function load(ctx: CrawlCtx): CrawlState | null {
  const state = getAdventure(ctx.db, ctx.advId)?.crawl;
  return state ? pruneCrawl(state, (id) => tokenOf(ctx, id) !== null) : null;
}

function running(ctx: CrawlCtx): CrawlState {
  const state = load(ctx);
  if (!state) throw new ActionError('crawlOff');
  return state;
}

function save(ctx: CrawlCtx, state: CrawlState | null): void {
  ctx.db
    .prepare('UPDATE adventures SET crawl = ? WHERE id = ?')
    .run(JSON.stringify(state), ctx.advId);
  ctx.rooms.broadcastCrawl(ctx.advId);
}

/** Szenen, auf denen Figuren der Runde stehen (Gruppe kann aufgeteilt sein). */
function scenesOf(ctx: CrawlCtx, order: readonly string[]): Scene[] {
  const ids = new Set(order.flatMap((id) => tokenOf(ctx, id)?.sceneId ?? []));
  return [...ids].flatMap((id) => getOne(ctx.db, 'scenes', toScene, id, ctx.advId) ?? []);
}

/** Begegnungsprobe je Szene; bei der ersten Begegnung ist Schluss. Nur die SL erfährt davon. */
function checkEncounters(ctx: CrawlCtx, scenes: readonly Scene[], round: number): void {
  for (const scene of scenes) {
    const rules = crawlRulesOf(scene);
    if (!encounterDue(rules, round) || !drawableTable(ctx.db, ctx.advId, rules.tableId!)) continue;
    const roll = ctx.rng(PERCENT);
    const met = roll <= rules.chance;
    const params = { round, roll, chance: rules.chance, scene: scene.name };
    ctx.post({
      kind: 'system',
      text: `Begegnungsprobe nach Runde ${round} (${scene.name}): ${roll} gegen ${rules.chance} % – ${met ? 'Begegnung!' : 'nichts.'}`,
      i18n: { key: met ? 'logCrawlMet' : 'logCrawlQuiet', params },
      roll: null,
      hidden: true,
      characterName: null,
      target: null,
    });
    if (!met) continue;
    ctx.rollTable(rules.tableId!);
    return;
  }
}

/** Eigene Figur (direkt oder über den Bogen), die der Spieler auch sehen darf? */
function ownedBy(ctx: CrawlCtx, tokenId: string | null, viewer: Viewer): boolean {
  const tok = tokenId ? tokenOf(ctx, tokenId) : null;
  if (!tok || tok.hidden) return false;
  if (owns(viewer, tok.ownerPlayerId)) return true;
  const sheet = tok.characterId
    ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId)
    : undefined;
  return owns(viewer, sheet?.ownerPlayerId);
}

function next(ctx: CrawlCtx, msg: Extract<CrawlMessage, { type: 'crawl.next' }>): void {
  const state = running(ctx);
  const current = crawlCurrent(state);
  // Zwei klicken gleichzeitig: Der zweite Klick überspringt niemanden.
  if (msg.round !== state.round || msg.from !== current) return;
  if (ctx.viewer.role === 'player' && !ownedBy(ctx, current, ctx.viewer))
    throw new ActionError('forbidden');
  if (ctx.inCombat) throw new ActionError('crawlInCombat');
  const { state: after, wrapped } = advanceCrawl(state);
  save(ctx, after);
  if (!wrapped) return;
  const scenes = scenesOf(ctx, state.order);
  // Aufgeteilte Gruppe: Es gilt die längste Dauer, unabhängig von der Zugfolge.
  const minutes = Math.max(0, ...scenes.map((s) => crawlRulesOf(s).minutes));
  const clock = minutes ? passTime(ctx, minutes * MINUTE) : null;
  lastWrap.set(ctx.advId, { before: state, clock });
  checkEncounters(ctx, scenes, state.round);
}

function back(ctx: CrawlCtx): void {
  const state = running(ctx);
  if (ctx.inCombat) throw new ActionError('crawlInCombat');
  if (state.done.length) return save(ctx, { ...state, done: state.done.slice(0, -1) });
  const wrap = lastWrap.get(ctx.advId);
  if (wrap?.before.round !== state.round - 1) throw new ActionError('crawlNoBack');
  lastWrap.delete(ctx.advId);
  if (wrap.clock) rewindTime(ctx, wrap.clock);
  // Zugfolge von jetzt: Seither können Figuren dazugekommen oder umsortiert sein.
  const done = wrap.before.done.filter((id) => state.order.includes(id));
  save(ctx, { ...state, round: wrap.before.round, done });
}

/** Zugfolge nach Initiative; bei Gleichstand bleibt die bisherige Reihenfolge. */
function rollOrder(ctx: CrawlCtx): void {
  const state = running(ctx);
  const rolled = state.order.map((id) => {
    const token = tokenOf(ctx, id)!;
    const roll = rollDice(initiativeExpression(ctx, token), ctx.rng);
    ctx.post({
      kind: 'roll',
      text: INITIATIVE_LABEL,
      roll,
      hidden: ctx.rooms.combatantSecret(ctx.advId, { hidden: token.hidden, tokenId: id }),
      about: id,
      characterName: token.name,
      who: { speaker: { tokenId: id, characterId: token.characterId } },
      target: null,
    });
    return { id, total: roll.total };
  });
  save(ctx, { ...state, order: rolled.sort((a, b) => b.total - a.total).map((x) => x.id) });
}

function updateRules(ctx: CrawlCtx, msg: Extract<CrawlMessage, { type: 'crawl.update' }>): void {
  const scene = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  if (msg.tableId && !getOne(ctx.db, 'roll_tables', (r) => r, msg.tableId, ctx.advId))
    throw new ActionError('notFound', { what: 'table' });
  const now = crawlRulesOf(scene);
  const crawl: CrawlRules = {
    minutes: msg.minutes ?? now.minutes,
    tableId: msg.tableId === undefined ? now.tableId : msg.tableId,
    chance: msg.chance ?? now.chance,
    every: msg.every ?? now.every,
  };
  ctx.db.prepare('UPDATE scenes SET crawl = ? WHERE id = ?').run(JSON.stringify(crawl), scene.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...scene, crawl });
}

/** Nachrichten `crawl.*`; Spielern lässt actions.ts nur `crawl.next` durch. */
export function handleCrawl(ctx: CrawlCtx, msg: CrawlMessage): void {
  switch (msg.type) {
    case 'crawl.set':
      if (msg.ids.some((id) => !tokenOf(ctx, id)))
        throw new ActionError('notFound', { what: 'token' });
      save(ctx, reorderCrawl(load(ctx), msg.ids));
      return;
    case 'crawl.roll':
      rollOrder(ctx);
      return;
    case 'crawl.next':
      next(ctx, msg);
      return;
    case 'crawl.back':
      back(ctx);
      return;
    case 'crawl.stop':
      lastWrap.delete(ctx.advId);
      save(ctx, null);
      return;
    case 'crawl.update':
      updateRules(ctx, msg);
      return;
  }
}
