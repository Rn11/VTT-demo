import {
  DiceError,
  NO_REACTION,
  NO_SKIPS,
  attacksPerAction,
  cellsBetween,
  characterQuickRolls,
  damageParts,
  isMobRoll,
  quickAttack,
  rechargeSpent,
  spend,
  turnMembers,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Message,
  type MobSkips,
  type MobTag,
  type QuickRoll,
  type Token,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { ActionError } from './actions';
import { economyOf } from './buffs';
import { combatantSheet } from './economy';
import { editionOf, getOne, toMessage, toScene, toToken } from './repo';
import { appliedDamage } from './reroll';
import type { Viewer } from './visibility';

/**
 * Gruppenangriff (shared/mob.ts): prüft je Mitglied Aktion, Verfassung und Reichweite und schickt die
 * Angriffe dann einzeln durch den gewöhnlichen Wurf. Nur für die Spielleitung.
 */

export type MobMessage = Extract<ClientMessage, { type: `mob.${string}` }>;
type AttackMessage = Extract<MobMessage, { type: 'mob.attack' }>;
type RollMessage = Extract<ClientMessage, { type: 'dice.roll' }>;

export interface MobCtx {
  db: Db;
  advId: string;
  viewer: Viewer;
  combat: Combat;
  /** Wirft, wenn dieser Angriff nicht geht (Reichweite, Deckung, Munition). */
  check: (m: RollMessage) => void;
  run: (m: ClientMessage, mob?: MobTag) => void;
}

type DbCtx = Pick<MobCtx, 'db' | 'advId'>;

/** Nur D&D-5e-Bögen führen Buch über ihre Aktion. */
const ECONOMY_TEMPLATE = 'dnd5e';
const OUT_OF_REACH: ReadonlySet<string> = new Set(['outOfReach', 'outOfRange', 'totalCover']);

/** Angriffe einer Gruppe in der Reihenfolge, in der sie fielen. */
export const mobMessages = ({ db, advId }: DbCtx, mobId: string): Message[] =>
  (
    db
      .prepare(
        `SELECT * FROM messages WHERE adventure_id = ? AND attack IS NOT NULL
         AND json_extract(attack, '$.mob.id') = ? ORDER BY rowid`,
      )
      .all(advId, mobId) as Record<string, unknown>[]
  ).map(toMessage);

export function handleMob(ctx: MobCtx, msg: MobMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  if (msg.type === 'mob.apply') applyMob(ctx, msg.mobId);
  else attackAsMob(ctx, msg);
}

interface Member {
  c: Combatant;
  as: string;
  tok: Token | null;
  sheet: Character;
}
type Plan = { rolls: RollMessage[] } | { skip: keyof MobSkips };

/** Wer am Zug zur Gruppe gehört: gleichartige NSC mit Bogen. */
function memberOf(ctx: MobCtx, c: Combatant): Member | null {
  const tok = c.tokenId ? (getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) ?? null) : null;
  const sheet = combatantSheet({ ...ctx, isGm: true }, c);
  // Die Figur spricht, nicht der Bogen: Mehrere Figuren können sich einen Bogen teilen.
  return sheet && !sheet.ownerPlayerId ? { c, as: tok?.id ?? sheet.id, tok, sheet } : null;
}

const canAct = ({ c, tok, sheet }: Member): boolean =>
  !c.surprised &&
  tok?.hp !== 0 &&
  ![...(tok?.conditions ?? []), ...sheet.conditions].some((x) => NO_REACTION.includes(x));

/** Ziele auf der Szene der Figur, nächstes zuerst; ohne Figur in der gewählten Reihenfolge. */
function nearest(ctx: MobCtx, tok: Token | null, targets: readonly Token[]): Token[] {
  const scene = tok && getOne(ctx.db, 'scenes', toScene, tok.sceneId, ctx.advId);
  if (!tok || !scene) return [...targets];
  return targets
    .filter((t) => t.sceneId === tok.sceneId && t.id !== tok.id)
    .toSorted(
      (a, b) => cellsBetween(tok, a, scene.gridSize) - cellsBetween(tok, b, scene.gridSize),
    );
}

/** Angriffe eines Mitglieds: je Schnellwurf das nächste erreichbare Ziel, solange die Aktion reicht. */
function planMember(ctx: MobCtx, m: Member, msg: AttackMessage, targets: readonly Token[]): Plan {
  if (!canAct(m)) return { skip: 'unable' };
  const rolls = characterQuickRolls(m.sheet, editionOf(ctx));
  const tracked = m.sheet.templateId === ECONOMY_TEMPLATE;
  const buffs = economyOf(ctx, m.as);
  const near = nearest(ctx, m.tok, targets);
  const found: RollMessage[] = [];
  let state = m.c;
  let skip: keyof MobSkips = 'unable';
  for (const label of msg.labels) {
    const i = rolls.findIndex((q) => q.label === label);
    const q = rolls[i];
    if (!q || !isMobRoll(rolls, i) || q.usable === false || rechargeSpent(m.c, label)) continue;
    const cost = q.cost ?? 'attack';
    const paid = tracked ? spend(state, cost, attacksPerAction(m.sheet.values), true, buffs) : null;
    if (paid?.over) {
      if (skip === 'unable') skip = 'spent';
      continue;
    }
    const roll = reachable(ctx, near, (id) => rollOf(m, msg, rolls, i, id));
    if (roll === 'reach') skip = 'reach';
    if (typeof roll === 'string') continue;
    found.push({ ...roll, cost });
    state = paid?.combatant ?? state;
  }
  return found.length ? { rolls: found } : { skip };
}

const rollOf = (
  m: Member,
  msg: AttackMessage,
  rolls: readonly QuickRoll[],
  i: number,
  targetId: string,
): RollMessage => {
  const q = rolls[i]!;
  return {
    type: 'dice.roll',
    expression: q.expression,
    label: q.label,
    as: m.as,
    hidden: msg.hidden ?? m.c.hidden,
    attack: quickAttack(rolls, i, [targetId], msg.cover),
    ...(q.use ? { use: q.use } : {}),
  };
};

/** Erstes Ziel, das dieser Angriff erreicht. */
function reachable(
  ctx: MobCtx,
  targets: readonly Token[],
  roll: (targetId: string) => RollMessage,
): RollMessage | 'reach' | 'unable' {
  for (const t of targets) {
    const m = roll(t.id);
    try {
      ctx.check(m);
      return m;
    } catch (err) {
      // Unlesbarer Würfelausdruck im Bogen: Den Grund nennen, statt still niemanden angreifen zu lassen.
      if (err instanceof DiceError)
        throw new ActionError('diceExpression', { ...err.params, reason: err.code });
      if (!(err instanceof ActionError)) throw err;
      if (!OUT_OF_REACH.has(err.code)) return 'unable';
    }
  }
  return 'reach';
}

function attackAsMob(ctx: MobCtx, msg: AttackMessage): void {
  const { combat } = ctx;
  if (!combat.active) throw new ActionError('noCombat');
  const targets = [...new Set(msg.targetIds)].map((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!t) throw new ActionError('notFound', { what: 'token' });
    return t;
  });
  const members = turnMembers(combat).flatMap((c) => memberOf(ctx, c) ?? []);
  const plans = members.map((m) => planMember(ctx, m, msg, targets));
  const skipped = plans.reduce<MobSkips>(
    (sum, p) => ('skip' in p ? { ...sum, [p.skip]: sum[p.skip] + 1 } : sum),
    NO_SKIPS,
  );
  const ready = plans.flatMap((p) => ('rolls' in p ? [p.rolls] : []));
  if (!ready.length) throw new ActionError('mobNobody', { ...skipped });
  const id = newId();
  let first = true;
  for (const rolls of ready) {
    const by = newId();
    for (const roll of rolls) {
      try {
        ctx.run(roll, { id, by, ...(first ? { skipped } : {}) });
        first = false;
      } catch (err) {
        // Eben noch möglich: Ein früherer Angriff hat das Ziel weggestoßen oder die letzte Munition
        // aus dem gemeinsamen Bogen verbraucht. Dieser entfällt, die übrigen laufen weiter.
        if (!(err instanceof ActionError)) throw err;
      }
    }
  }
}

const hpOf = (ctx: DbCtx, tokenId: string): number | null =>
  getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId)?.hp ?? null;

/**
 * Offene Treffer der Reihe nach anwenden, jeder für sich (Resistenz, Konzentration, Todesrettung).
 * Fällt ein Ziel dabei, bleiben die übrigen Treffer darauf offen: Ob weiter auf den Gefallenen
 * eingeschlagen wird, entscheidet die Spielleitung mit dem nächsten Klick.
 */
function applyMob(ctx: MobCtx, mobId: string): void {
  const rows = mobMessages(ctx, mobId);
  if (!rows.length) throw new ActionError('notFound', { what: 'message' });
  const fallen = new Set<string>();
  for (const { id, attack } of rows) {
    const x = attack?.targets.find((t) => t.outcome === 'hit' || t.outcome === 'crit');
    if (!attack?.damage || !x || fallen.has(x.tokenId) || appliedDamage(ctx, id).length) continue;
    const before = hpOf(ctx, x.tokenId);
    if (before === null) continue;
    const { damageType } = attack;
    const [main, ...extra] = damageParts(
      { amount: attack.damage.total, ...(damageType ? { damageType } : {}) },
      attack.extras,
    );
    if (!main) continue;
    ctx.run({
      type: 'token.hpDelta',
      ids: [x.tokenId],
      delta: -main.amount,
      ...(main.damageType ? { damageType: main.damageType } : {}),
      ...(extra.length ? { extra } : {}),
      source: id,
    });
    if (before > 0 && hpOf(ctx, x.tokenId) === 0) fallen.add(x.tokenId);
  }
}
