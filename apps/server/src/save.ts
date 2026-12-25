import {
  type Advantage,
  type Combat,
  type DamageType,
  type Message,
  type Rng,
  type SaveAbility,
  type SaveEffect,
  type SaveResult,
  type SaveTarget,
  type Token,
  combatantOfToken,
  dodging,
  isStaggered,
  parseDice,
  rollDice,
  saveEffectOf,
  saveExpression,
  sleepless,
  type BuffKey,
  buffSaveAdvantage,
  buffSaveTerm,
} from '@vtt/shared';
import { throwDice, type Hand } from './handDice';
import { withEffects } from './effects';
import { evasionOf, traitEdge } from './traits';
import type { Db } from './db';
import { defenseField } from './damage';
import { getOne, toCharacter, toMessage, toScene, toToken, editionOf } from './repo';
import { ActionError } from './actions';
import { canResist } from './legendary';
import { auraSaveTerm } from './areas';
import {
  sceneTokens,
  visibilityContext,
  visibleEntity,
  visibleMessage,
  type Viewer,
} from './visibility';
import { requireSettled } from './counterspell';
import { owns } from './standIn';

interface SaveCtx {
  db: Db;
  advId: string;
  activeSceneId: string | null;
  viewer: Viewer;
  /** Kampfstand: Ausweichen gibt Vorteil auf GE-Rettungswürfe. */
  combat?: Combat;
  /** Die SL löst aus, der Wurf bleibt für Spieler sichtbar (eigene Figur stürzt sofort). */
  openRoll?: boolean;
}

export interface CastRequest extends SaveEffect {
  targetIds: string[];
  ability: SaveAbility;
  dc: number;
  half: boolean;
  damage?: string;
  damageType?: DamageType;
  buff?: BuffKey;
  /** Metamagie: Ziel mit Nachteil, Ziele ohne Wurf. */
  hampered?: string;
  spared?: readonly string[];
  /** Verschonte nehmen auch keinen halben Schaden (2024). */
  unharmed?: boolean;
  /** Zauber oder andere magische Wirkung (Magieresistenz). */
  magic?: boolean;
}

const notFound = (what: 'token' | 'message'): never => {
  throw new ActionError('notFound', { what });
};

/** Dummy-Spieler ohne eigene Figuren: sieht nur, was alle Spieler sehen. */
const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };

/** Server würfelt als Spielleitung (Rettungen von NSC nach Angriffs-Zusatzwirkung). */
export const GM_SERVER: Viewer = { role: 'gm', gmId: '', name: '' };

/** Ziele ohne Spieler (Monster, NSC): weder Figur noch Bogen gehört einem Spieler. */
export function npcTargets(ctx: SaveCtx, targets: readonly SaveTarget[]): string[] {
  return targets
    .filter((x) => {
      const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
      if (!t || t.ownerPlayerId) return false;
      const c = t.characterId
        ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
        : null;
      return !c?.ownerPlayerId;
    })
    .map((x) => x.tokenId);
}

function visibilityOf(ctx: SaveCtx) {
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  return {
    vis: visibilityContext(ctx.activeSceneId, scene, () => sceneTokens(ctx.db, ctx.advId, scene)),
  };
}

/** Sehen auch Spieler ohne eigene Sicht diese Figur? */
export function seenByAll(ctx: SaveCtx): (t: Token) => boolean {
  const { vis } = visibilityOf(ctx);
  return (t) => visibleEntity(ANY_PLAYER, 'token', t, vis) !== null;
}

/**
 * Zauber wirken: Schaden einmal würfeln, Ziele (Spieler: nur sichtbare) mit offenem
 * Rettungswurf eintragen.
 */
export function castSpell(
  ctx: SaveCtx,
  req: CastRequest,
  rng: Rng,
  hand?: Hand,
): { roll: ReturnType<typeof rollDice> | null; save: SaveResult } {
  if (req.damage) parseDice(req.damage);
  const { vis } = visibilityOf(ctx);
  const halved = req.half && !!req.damage;
  const targets: SaveTarget[] = [...new Set(req.targetIds)].map((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? notFound('token');
    if (!visibleEntity(ctx.viewer, 'token', t, vis)) notFound('token');
    const secret = !visibleEntity(ANY_PLAYER, 'token', t, vis);
    // Magischer Schlaf: Wer nicht schläft, besteht ohne Wurf.
    const awake = !!req.deepen && !!req.magic && neverSleeps(ctx, t);
    return {
      tokenId: t.id,
      name: t.name,
      outcome: awake || req.spared?.includes(t.id) ? 'success' : 'pending',
      roll: null,
      ...(req.spared?.includes(t.id)
        ? {
            spared: true,
            ...(req.unharmed ? { unharmed: true } : {}),
            ...(halved ? evasionOf(ctx, t.id, req.ability) : {}),
          }
        : {}),
      ...(req.hampered === t.id ? { mode: 'disadvantage' as const } : {}),
      ...(secret ? { secret: true } : {}),
      ...(req.damage ? defenseField(ctx.db, ctx.advId, t, req.damageType) : {}),
    };
  });
  const roll = req.damage ? throwDice(hand, req.damage, rng) : null;
  const save: SaveResult = {
    dc: req.dc,
    ability: req.ability,
    half: req.half,
    ...saveEffectOf(req),
    ...(req.damage && req.damageType ? { damageType: req.damageType } : {}),
    ...(req.buff ? { buff: req.buff } : {}),
    ...(req.magic ? { magic: true } : {}),
    targets,
  };
  return { roll, save };
}

const neverSleeps = (ctx: SaveCtx, t: Token): boolean =>
  !!t.characterId &&
  sleepless(editionOf(ctx), getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId));

/** Ziele einer Dauerwirkung prüfen (Spieler: nur sichtbare Figuren). */
export function buffTargets(ctx: SaveCtx, ids: readonly string[]): string[] {
  const { vis } = visibilityOf(ctx);
  return [...new Set(ids)].map((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? notFound('token');
    if (!visibleEntity(ctx.viewer, 'token', t, vis)) notFound('token');
    return t.id;
  });
}

/** Vorteil der Lage mit dem des Ziels verrechnen (Vorteil und Nachteil heben sich auf). */
const saveMode = (adv: boolean, dis: boolean, own: SaveTarget['mode']): Advantage => {
  const up = adv || own === 'advantage';
  const down = dis || own === 'disadvantage';
  return up === down ? 'normal' : up ? 'advantage' : 'disadvantage';
};

/** Darf der Betrachter für diese Figur würfeln? SL immer, Spieler nur für eigene Figuren. */
function mayRoll(ctx: SaveCtx, tokenId: string): boolean {
  const v = ctx.viewer;
  if (v.role === 'gm') return true;
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!t) return false;
  if (owns(v, t.ownerPlayerId)) return true;
  const c = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  return !!c && owns(v, c.ownerPlayerId);
}

export interface RolledSaves {
  message: Message;
  /** Neu gescheiterte Figuren. */
  failed: string[];
  resisted: string[];
  /** Jetzt gewürfelte Ziele mit Ergebnis. */
  rolled: SaveTarget[];
}

/**
 * Rettungswürfe offener Ziele würfeln: W20 + Rettungswurfbonus des verknüpften Bogens
 * gegen den SG. Gibt die aktualisierte Nachricht und die neu gescheiterten Figuren zurück
 * (oder null, wenn nichts offen war).
 */
export function rollSaves(
  ctx: SaveCtx,
  messageId: string,
  tokenIds: string[],
  rng: Rng,
  hand?: Hand,
): RolledSaves | null {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId);
  const msg = row ? toMessage(row as Record<string, unknown>) : null;
  if (!msg?.save || !visibleMessage(ctx.viewer, msg)) return notFound('message');
  // Unterbrochener Zauber: keine Rettungswürfe mehr.
  requireSettled(msg);
  const save = msg.save;
  const wanted = new Set(tokenIds);
  for (const id of wanted) {
    const target = save.targets.find((x) => x.tokenId === id);
    // Spieler kennen verdeckte Ziele nicht.
    if (!target || (target.secret && ctx.viewer.role !== 'gm')) notFound('token');
    if (!mayRoll(ctx, id)) throw new ActionError('forbidden');
  }
  let changed = false;
  const failed: string[] = [];
  const rolled: SaveTarget[] = [];
  const resisted: string[] = [];
  const halved = save.half && !!msg.roll;
  const econ = ctx.combat && { db: ctx.db, advId: ctx.advId, combat: ctx.combat, isGm: true };
  const targets = save.targets.map((x): SaveTarget => {
    if (!wanted.has(x.tokenId) || x.outcome !== 'pending') return x;
    changed = true;
    const tok = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    const c = tok?.characterId
      ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId)
      : null;
    const dodge = save.ability === 'dex' && !!tok && !!ctx.combat && dodging(ctx.combat, tok);
    // Segnen/Verderben ±1W4, Verlangsamen −2 auf GE, Hast Vorteil auf GE.
    const adv = dodge || buffSaveAdvantage(tok?.buffs, save.ability);
    // Taumelhieb: Nachteil auf den nächsten Rettungswurf; verbraucht ihn `settleSaves`.
    const staggered = !!tok && !!ctx.combat && isStaggered(combatantOfToken(ctx.combat, tok));
    // Magieresistenz, Gefahrengespür … (shared/traits.ts); Sonnenlicht kann hier auch schaden.
    const edge = traitEdge(ctx, x.tokenId, { kind: 'save', ...save });
    const gifted = edge.sources.some((s) => s.effect === 'advantage');
    const hindered = edge.sources.some((s) => s.effect === 'disadvantage');
    const mode = saveMode(adv || gifted, staggered || hindered, x.mode);
    const roll = edge.note(
      throwDice(
        hand,
        edge.lucky(
          withEffects(
            ctx,
            x.tokenId,
            'save',
            saveExpression(editionOf(ctx), c ?? null, save.ability, mode) +
              buffSaveTerm(tok?.buffs, save.ability) +
              auraSaveTerm(ctx, x.tokenId),
          ),
        ),
        rng,
        x.name,
      ),
    );
    // Legendäre Resistenz (nur von der SL gewürfelte Monster): Misserfolg wird Erfolg.
    const resist =
      roll.total < save.dc && ctx.viewer.role === 'gm' && econ ? canResist(econ, x.tokenId) : null;
    if (resist) resisted.push(resist.id);
    const outcome = roll.total >= save.dc || resist ? 'success' : 'fail';
    if (outcome === 'fail') failed.push(x.tokenId);
    const done: SaveTarget = {
      ...x,
      roll,
      outcome,
      ...(resist ? { legendary: true } : {}),
      ...(halved ? evasionOf(ctx, x.tokenId, save.ability) : {}),
      ...(ctx.viewer.role === 'gm' && !ctx.openRoll ? { byGm: true } : {}),
    };
    rolled.push(done);
    return done;
  });
  if (!changed) return null;
  const next: SaveResult = { ...save, targets };
  ctx.db.prepare('UPDATE messages SET save = ? WHERE id = ?').run(JSON.stringify(next), msg.id);
  return { message: { ...msg, save: next }, failed, resisted, rolled };
}
