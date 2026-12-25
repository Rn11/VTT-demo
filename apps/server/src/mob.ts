import {
  DiceError,
  MOB_ATTACKS_MAX,
  NO_REACTION,
  NO_SKIPS,
  attacksPerAction,
  cellsBetween,
  characterQuickRolls,
  targetParts,
  isMobRoll,
  openReactions,
  quickAttack,
  rechargeMin,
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
import { appliedDamage } from './appliedDamage';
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
  broadcast: (m: Message) => void;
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
  if (msg.type === 'mob.apply') applyMob(ctx, msg.mobId, msg.force === true);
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
  // Figur von der Karte gelöscht: Der Eintrag im Kampf bleibt, greift aber nicht mehr an.
  !(c.tokenId && !tok) &&
  (tok ? tok.hp : sheet.values.hp) !== 0 &&
  ![...(tok?.conditions ?? []), ...sheet.conditions].some((x) => NO_REACTION.includes(x));

/** Ziele auf der Szene der Figur, nächstes zuerst, Gefallene zuletzt; ohne Figur in der gewählten Reihenfolge. */
function nearest(ctx: MobCtx, tok: Token | null, targets: readonly Token[]): Token[] {
  const scene = tok && getOne(ctx.db, 'scenes', toScene, tok.sceneId, ctx.advId);
  if (!tok || !scene) return [...targets];
  return targets
    .filter((t) => t.sceneId === tok.sceneId && t.id !== tok.id)
    .toSorted(
      (a, b) =>
        Number(a.hp === 0) - Number(b.hp === 0) ||
        cellsBetween(tok, a, scene.gridSize) - cellsBetween(tok, b, scene.gridSize),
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
  for (const [n, label] of msg.labels.entries()) {
    const i = rolls.findIndex((q) => q.label === label);
    const q = rolls[i];
    if (!q || !isMobRoll(rolls, i) || q.usable === false || rechargeSpent(m.c, label)) continue;
    // Aufladung: einmal je Klick, auch wenn der Name mehrfach gewünscht ist.
    if (rechargeMin(label) !== null && msg.labels.indexOf(label) < n) continue;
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
    hidden: m.c.hidden || msg.hidden === true,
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
  if (members.length * msg.labels.length > MOB_ATTACKS_MAX)
    throw new ActionError('mobTooMany', { max: MOB_ATTACKS_MAX });
  const plans = members.map((m) => planMember(ctx, m, msg, targets));
  const skipped = plans.reduce<MobSkips>(
    (sum, p) => ('skip' in p ? { ...sum, [p.skip]: sum[p.skip] + 1 } : sum),
    NO_SKIPS,
  );
  const ready = plans.flatMap((p) => ('rolls' in p ? [p.rolls] : []));
  if (!ready.length) throw new ActionError('mobNobody', { ...skipped });
  const id = newId();
  let first = true;
  let dropped = 0;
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
        dropped++;
      }
    }
  }
  if (!dropped) return;
  const [head] = mobMessages(ctx, id);
  if (!head) throw new ActionError('mobNobody', { ...skipped });
  retag(ctx, head, { skipped: { ...skipped, dropped } });
}

/** Marke am gespeicherten Angriff ergänzen und verteilen. */
export function retag(
  ctx: DbCtx & Pick<MobCtx, 'broadcast'>, msg: Message, add: Partial<MobTag>): void {
  const { attack } = msg;
  if (!attack?.mob) return;
  const next = { ...msg, attack: { ...attack, mob: { ...attack.mob, ...add } } };
  ctx.db
    .prepare('UPDATE messages SET attack = ? WHERE id = ? AND adventure_id = ?')
    .run(JSON.stringify(next.attack), msg.id, ctx.advId);
  ctx.broadcast(next);
}

const hpOf = (ctx: DbCtx, tokenId: string): number | null =>
  getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId)?.hp ?? null;

/**
 * Offene Treffer der Reihe nach anwenden, jeder für sich (Resistenz, Konzentration, Todesrettung).
 * Fällt ein Ziel dabei, bleiben die übrigen Treffer darauf offen: Ob weiter auf den Gefallenen
 * eingeschlagen wird, entscheidet die Spielleitung mit dem nächsten Klick, je Klick ein Treffer.
 * Kann ein Ziel noch reagieren (Schild), wartet sein Schaden, außer mit `force`.
 */
function applyMob(ctx: MobCtx, mobId: string, force: boolean): void {
  const rows = mobMessages(ctx, mobId);
  if (!rows.length) throw new ActionError('notFound', { what: 'message' });
  const reacting = new Set(force ? [] : rows.flatMap((m) => openReactions(m, ctx.combat)));
  const fallen = new Set<string>();
  let waiting = false;
  for (const row of rows) {
    const { id, attack } = row;
    const x = attack?.targets.find((t) => t.outcome === 'hit' || t.outcome === 'crit');
    if (!attack?.damage || !x || attack.mob?.settled || fallen.has(x.tokenId)) continue;
    if (hpOf(ctx, x.tokenId) === null || appliedDamage(ctx, id).length) continue;
    if (reacting.has(x.tokenId) || (!force && openReactions(row, ctx.combat).length)) {
      waiting = true;
      continue;
    }
    const [main, ...extra] = targetParts(attack, x);
    if (!main) {
      // Eine Reaktion hat allen Schaden genommen: erledigt.
      if (x.cut) retag(ctx, row, { settled: true });
      continue;
    }
    ctx.run({
      type: 'token.hpDelta',
      ids: [x.tokenId],
      delta: -main.amount,
      ...(main.damageType ? { damageType: main.damageType } : {}),
      ...(extra.length ? { extra } : {}),
      source: id,
    });
    // Nichts gebucht (immun, gefallener NSC): erledigt, sonst bliebe der Treffer ewig offen.
    if (!appliedDamage(ctx, id).length) retag(ctx, row, { settled: true });
    else if (hpOf(ctx, x.tokenId) === 0) fallen.add(x.tokenId);
  }
  if (waiting) throw new ActionError('mobReaction');
}
