import {
  canLayOn,
  HEAL_MAX_TARGETS,
  healEnds,
  healLimit,
  healPoolLeft,
  healRange,
  healRoom,
  isHealPool,
  isSelfHealing,
  itemSpellEntry,
  MELEE_REACH,
  metersPerCell,
  UNKNOWN_NAME,
  type Character,
  type ClientMessage,
  type Condition,
  type HealPool,
  type HealResult,
  type HealTarget,
  type Message,
  type SheetItem,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { distance, playerSide } from './attack';
import type { ConditionCtx } from './conditions';
import { linkedTokens } from './hplink';
import { nameFor } from './knowledge';
import type { CastExtras } from './metamagic';
import { editionOf, getOne, toCharacter, toMessage, toScene, toToken } from './repo';
import { buffTargets, seenByAll } from './save';
import { requireSettled } from './counterspell';
import { absentIds, owns } from './standIn';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';

/**
 * Heilung mit Ziel: Der Wurf merkt sich, wen er heilt; „Anwenden“ bucht die Punkte über
 * `token.hpDelta`. Eigene und verbündete Figuren heilt der Wirkende selbst, alle anderen die SL.
 * Massen-Heilung und Leben bewahren sind ein Vorrat (`pool`): Der Wirkende verteilt die Wurfsumme
 * frei, jeder Schritt ist ein Eintrag im Protokoll.
 */

type Store = Pick<ConditionCtx, 'db' | 'advId'>;
type HealCtx = Store & { viewer: Viewer; activeSceneId: string | null };
/** Punkte je Figur gutschreiben, ein Eintrag im Protokoll. */
export type GiveHeal = (
  points: ReadonlyMap<string, number>,
  source: string,
  /** Zustände, die der Zauber nebenbei beendet. */
  ends?: readonly Condition[],
) => void;

function sheetOf(ctx: Store, as: string): Character | null {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  return getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
}

/** Eigene Figur des Wirkenden auf der laufenden Szene. */
function selfToken(ctx: HealCtx, as: string): Token | null {
  const own = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  if (own) return own;
  return linkedTokens(ctx.db, ctx.advId, as).find((t) => t.sceneId === ctx.activeSceneId) ?? null;
}

/** Name im Bogen ohne den gewählten Grad. */
export const spellName = (label: string): string => label.trim().replace(/ \([^()]*\d\)$/, '');

/** Eintrag des Bogens hinter dem Wurf, auch ein Zauber in einem Gegenstand. */
export function healSource(c: Character | null, name: string): SheetItem | undefined {
  return (
    c?.items.find((x) => x.name === name) ??
    c?.items
      .flatMap((x) => (x.spells ?? []).map((s) => itemSpellEntry(x, s)))
      .find((x) => x.name === name)
  );
}

/** Weitreichender Zauber: doppelte Reichweite, Berührung reicht 9 m weit. */
const TOUCH_FAR = 9;
const farther = (range: number): number => (range <= MELEE_REACH ? TOUCH_FAR : range * 2);

/** Zu weit weg? Nur ein Hinweis; steht der Wirkende nicht auf der Szene, prüft niemand. */
function tooFar(
  ctx: Store,
  as: string,
  t: Token,
  range: number | undefined,
): HealTarget['far'] | undefined {
  const scene =
    range === undefined ? null : getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  if (!scene || range === undefined) return undefined;
  const own = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  const from = (own ? [own] : linkedTokens(ctx.db, ctx.advId, as)).filter(
    (x) => x.sceneId === t.sceneId,
  );
  if (!from.length || from.some((x) => x.id === t.id)) return undefined;
  const dist = distance(scene, from, t);
  // Direkt daneben zählt immer, auch bei größeren Feldern.
  return dist > Math.max(range, metersPerCell(scene)) + 0.01 ? { dist, max: range } : undefined;
}

export const isAlly = (ctx: Store, t: Token): boolean =>
  t.stance === 'friend' || playerSide(ctx, t);

export function ownerOf(ctx: Store, t: Token): string | null {
  if (t.ownerPlayerId || !t.characterId) return t.ownerPlayerId;
  return getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)?.ownerPlayerId ?? null;
}

/** Eintrag am Wurf für eine Figur. */
function targetOf(
  ctx: HealCtx,
  as: string,
  t: Token,
  range: number | undefined,
  seen: (t: Token) => boolean,
): HealTarget {
  const owner = ownerOf(ctx, t);
  const far = tooFar(ctx, as, t, range);
  return {
    tokenId: t.id,
    name: t.name,
    ...(isAlly(ctx, t) ? { ally: true as const } : {}),
    ...(far ? { far } : {}),
    ...(owner ? { owner } : {}),
    ...(seen(t) ? {} : { secret: true as const }),
  };
}

/** Sichtbare, anwesende Figuren auf der Seite des Wirkenden, die nächsten zuerst. */
function sameSide(ctx: HealCtx, as: string, range: number | undefined): Token[] {
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  if (!scene) return [];
  const all = sceneTokens(ctx.db, ctx.advId, scene);
  const vis = visibilityContext(ctx.activeSceneId, scene, () => all);
  const sheet = sheetOf(ctx, as);
  const mine = all.filter((t) => t.id === as || (!!sheet && t.characterId === sheet.id));
  const party = !!sheet?.ownerPlayerId || !mine.length || mine.some((t) => isAlly(ctx, t));
  const absent = absentIds(ctx.db, ctx.advId);
  const present = (t: Token) => mine.includes(t) || !absent.has(ownerOf(ctx, t) ?? '');
  const away = (t: Token) => (!mine.length || mine.includes(t) ? 0 : distance(scene, mine, t));
  return all
    .filter(
      (t) =>
        (mine.includes(t) ||
          (party ? isAlly(ctx, t) : !isAlly(ctx, t) && mine.some((m) => m.stance === t.stance))) &&
        present(t) &&
        visibleEntity(ctx.viewer, 'token', t, vis) !== null &&
        !tooFar(ctx, as, t, range),
    )
    .map((t) => ({ t, at: away(t) }))
    .sort((a, b) => a.at - b.at)
    .map(({ t }) => t);
}

/** Kennt die Figur ihre TP? „Bis zur Hälfte“ braucht das Maximum. */
const hasHp = (t: Token, pool?: HealPool): boolean =>
  pool?.half ? t.hpMax !== null : t.hp !== null || t.hpMax !== null;

function requireHealable(t: Token, name: string, pool?: HealPool): void {
  if (t.conditions.includes('dead')) throw new ActionError('healDead', { name });
  if (!hasHp(t, pool)) throw new ActionError('healNoHp', { name });
}

/**
 * Ziele eines Vorrats: ausgewählte Figuren und alle Verbündeten in Reichweite. Untote und
 * Konstrukte sind ausgenommen; die Art eines SL-Bogens bleibt geheim, dort verpufft die Heilung.
 */
export function planPool(
  ctx: HealCtx,
  as: string,
  targetIds: readonly string[],
  {
    range,
    pool,
    ...ends
  }: { range: number | undefined; pool: HealPool } & Pick<HealResult, 'ends'>,
): HealResult | null {
  const picked = buffTargets(ctx, targetIds).flatMap(
    (id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? [],
  );
  const immune = (t: Token) =>
    !!t.characterId &&
    !canLayOn(getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId));
  const owned = (t: Token) => ownerOf(ctx, t) !== null;
  for (const t of picked) {
    const name = nameFor(ctx.viewer, t);
    if (immune(t) && (ctx.viewer.role === 'gm' || owned(t)))
      throw new ActionError('healImmune', { name });
    requireHealable(t, name, pool);
  }
  // Immune der SL bleiben in der Liste: Ihr Fehlen verriete Spielern die Art.
  const near = sameSide(ctx, as, range).filter(
    (t) => !(immune(t) && owned(t)) && !t.conditions.includes('dead') && hasHp(t, pool),
  );
  // Mehrere Figuren desselben Bogens teilen sich die TP: eine genügt.
  const key = (t: Token) => t.characterId ?? t.id;
  const targets = [...picked, ...near]
    .filter((t, i, list) => list.findIndex((x) => key(x) === key(t)) === i)
    .slice(0, HEAL_MAX_TARGETS);
  if (!targets.length) return null;
  const seen = seenByAll(ctx);
  return {
    ...ends,
    targets: targets.map((t) => ({
      ...targetOf(ctx, as, t, range, seen),
      ...(immune(t) ? { immune: true as const } : {}),
    })),
    pool,
  };
}

/**
 * Ziele eines heilenden Wurfs prüfen, bevor er etwas kostet. Ohne Auswahl heilt der Wirkende sich
 * selbst; steht er nicht auf der Karte, bleibt es ein einfacher Wurf (null).
 */
export function planHeal(
  ctx: HealCtx,
  as: string,
  label: string,
  req: { targetIds: string[] },
  extras: Pick<CastExtras, 'twinned' | 'distant'> = {},
): HealResult | null {
  const name = spellName(label);
  const source = healSource(sheetOf(ctx, as), name);
  // Spieler beenden Zustände nur mit dem Zauber aus dem eigenen Bogen.
  const known = !!source || ctx.viewer.role === 'gm';
  const cured = known ? healEnds(editionOf(ctx), name) : [];
  const ends = cured.length ? { ends: [...cured] } : {};
  const reach = source && healRange(source);
  const range = reach !== undefined && extras.distant ? farther(reach) : reach;
  if (isHealPool(source?.note))
    return planPool(ctx, as, req.targetIds, { range, pool: {}, ...ends });
  // Spieler: nur sichtbare Figuren, alle anderen gelten als nicht vorhanden.
  const picked = isSelfHealing(label) ? [] : buffTargets(ctx, req.targetIds);
  const self = picked.length ? null : selfToken(ctx, as);
  const ids = self ? [self.id] : picked;
  if (!ids.length) return null;
  const max = healLimit(name, source?.note) + (extras.twinned ? 1 : 0);
  if (ids.length > max) throw new ActionError('buffTargets', { max });
  const seen = seenByAll(ctx);
  const targets = ids.flatMap((id): HealTarget[] => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    return t ? [targetOf(ctx, as, t, range, seen)] : [];
  });
  return { ...ends, targets };
}

/** Wurf mit Heilung laden; für den Betrachter unsichtbare gelten als nicht vorhanden. */
function healMessage(
  ctx: Store,
  id: string,
  viewer?: Viewer,
): (Message & { heal: HealResult }) | null {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId) as Record<string, unknown> | undefined;
  const m = row ? toMessage(row) : null;
  if (!m?.heal || (viewer && !visibleMessage(viewer, m))) return null;
  return { ...m, heal: m.heal };
}

function saveTargets(
  ctx: ConditionCtx,
  m: Message & { heal: HealResult },
  targets: HealTarget[],
): void {
  const heal: HealResult = { ...m.heal, targets };
  ctx.db.prepare('UPDATE messages SET heal = ? WHERE id = ?').run(JSON.stringify(heal), m.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...m, heal });
}

type OpenHeal = { m: Message & { heal: HealResult }; total: number };

/** Heilenden Wurf laden, dessen Punkte noch gelten. */
function openHeal(ctx: HealCtx, messageId: string, pool: boolean): OpenHeal {
  const m = healMessage(ctx, messageId, ctx.viewer);
  if (!m?.roll || !!m.heal.pool !== pool) throw new ActionError('notFound', { what: 'message' });
  requireSettled(m);
  return { m, total: Math.max(0, m.roll.total) };
}

/** Darf der Betrachter dieses Ziel jetzt heilen, und wirkt es? Liefert die Figur. */
function checkTarget(
  ctx: HealCtx,
  m: OpenHeal['m'],
  id: string,
): { entry: HealTarget; token: Token } {
  const { viewer } = ctx;
  const entry = m.heal.targets.find((x) => x.tokenId === id);
  const t = entry ? getOne(ctx.db, 'tokens', toToken, id, ctx.advId) : null;
  if (!entry || !t) throw new ActionError('notFound', { what: 'token' });
  // Frisch geprüft: Haltung und Besitzer können sich seit dem Wurf geändert haben.
  // Einen Vorrat verteilt nur der Wirkende (oder die SL), sonst reicht der Besitz der Figur.
  const mine = viewer.role === 'player' && m.authorId === viewer.playerId;
  const owned = owns(viewer, ownerOf(ctx, t));
  if (viewer.role !== 'gm' && !(owned && (mine || !m.heal.pool))) {
    if (!mine || !isAlly(ctx, t)) throw new ActionError('forbidden');
    // Inzwischen verborgen oder auf einer anderen Szene: gilt als nicht vorhanden.
    buffTargets(ctx, [id]);
  }
  const name = entry.unknown && viewer.role === 'player' ? UNKNOWN_NAME : nameFor(viewer, t);
  if (entry.done) throw new ActionError('healDone', { name });
  requireHealable(t, name, m.heal.pool);
  return { entry, token: t };
}

/** Gewürfelte Punkte gutschreiben, je Ziel einmal. */
export function applyHeal(
  ctx: ConditionCtx & HealCtx,
  msg: Extract<ClientMessage, { type: 'heal.apply' }>,
  give: GiveHeal,
): void {
  const { m, total } = openHeal(ctx, msg.messageId, false);
  const ids = [...new Set(msg.tokenIds)];
  ids.forEach((id) => checkTarget(ctx, m, id));
  give(new Map(ids.map((id) => [id, total])), m.id, m.heal.ends);
  saveTargets(
    ctx,
    m,
    m.heal.targets.map((x) => (ids.includes(x.tokenId) ? { ...x, done: true as const } : x)),
  );
}

/**
 * Vorrat verteilen: ein Schritt, je Ziel einmal; was übrig bleibt, lässt sich später vergeben.
 * Bezahlt wird das Zugeteilte, auch wenn es verpufft: Sonst verriete der Rest verdeckte TP.
 */
export function shareHeal(
  ctx: ConditionCtx & HealCtx,
  msg: Extract<ClientMessage, { type: 'heal.share' }>,
  give: GiveHeal,
): void {
  const { m, total } = openHeal(ctx, msg.messageId, true);
  // Vor allem anderen: Der Rest geht Fremde nichts an.
  if (ctx.viewer.role !== 'gm' && m.authorId !== ctx.viewer.playerId)
    throw new ActionError('forbidden');
  const pool = m.heal.pool!;
  const shares = new Map(msg.shares.map((x) => [x.tokenId, x.points]));
  const left = healPoolLeft(m.heal, total);
  if ([...shares.values()].reduce((a, b) => a + b, 0) > left)
    throw new ActionError('healPool', { left });
  const spared = new Set<string>();
  const points = [...shares].map(([id, n]): [string, number] => {
    const { entry, token } = checkTarget(ctx, m, id);
    if (entry.immune) spared.add(id);
    return [id, entry.immune ? 0 : Math.min(n, healRoom(token, pool) ?? n)];
  });
  const healing = new Map(points.filter(([id, n]) => n > 0 || (!!m.heal.ends && !spared.has(id))));
  if (healing.size) give(healing, m.id, m.heal.ends);
  const step = 1 + Math.max(0, ...m.heal.targets.map((x) => x.step ?? 0));
  saveTargets(
    ctx,
    m,
    m.heal.targets.map((x) => {
      const given = shares.get(x.tokenId);
      return given ? { ...x, done: true as const, given, step } : x;
    }),
  );
}

/** Heilung zurückgenommen: Am Wurf lässt sie sich wieder anwenden. */
export function reopenHeal(
  ctx: ConditionCtx,
  source: string | undefined,
  tokenIds: readonly string[],
): void {
  const m = source ? healMessage(ctx, source) : null;
  const hit = m?.heal.targets.filter((x) => x.done && tokenIds.includes(x.tokenId)) ?? [];
  if (!m || !hit.length) return;
  // Aus einem Vorrat: der ganze Schritt, auch wer die Punkte nicht brauchen konnte.
  const steps = new Set(hit.flatMap((x) => x.step ?? []));
  const reopened = (x: HealTarget) =>
    hit.includes(x) || (x.step !== undefined && steps.has(x.step));
  saveTargets(
    ctx,
    m,
    m.heal.targets.map((x) => {
      if (!reopened(x)) return x;
      const { done: _d, given: _g, step: _s, ...open } = x;
      return open;
    }),
  );
}
