import {
  TOKEN_HP_MAX,
  openReactions,
  settledDamage,
  type AutoHpMode,
  type ClientMessage,
  type Combat,
  type DamagePart,
  type Message,
  type Token,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { appliedDamage, touchedByHand, type Booking, type Bookings } from './appliedDamage';
import type { Db } from './db';
import { isAlly, ownerOf } from './heal';
import { mobMessages, retag } from './mob';
import {
  getAdventure,
  getOne,
  parseJson,
  toAdventure,
  toMessage,
  toToken,
  type AdventureRow,
} from './repo';
import type { Rooms } from './rooms';

/**
 * Schaden und Heilung von selbst buchen (Schalter `adventures.auto_hp`, shared/auto-hp.ts). Nach jeder
 * Aktion geht der Server die neuen und geänderten Würfe mit Ziel durch und bucht, was feststeht, wie
 * ein Klick der SL über `token.hpDelta`. Kann eine Reaktion den Schaden noch ändern, wartet der Wurf
 * (`messages.booking`), höchstens bis zum nächsten Zugwechsel.
 *
 * `messages.booked` hält je Figur fest, was gebucht wurde: Ändert sich der Wurf danach (Niederstrecken,
 * Wiederwurf, Omen), wird zurückgenommen und neu gebucht. Hat die SL selbst gebucht oder
 * zurückgenommen, bleibt es dabei. Würfe von vor dem Umschalten bleiben von Hand.
 */

type Row = Record<string, unknown>;

export interface BookingCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  /** Aktion als Spielleitung ausführen, als von selbst gebucht gekennzeichnet. */
  run: (m: ClientMessage) => void;
  /** Meldung ins Protokoll. */
  post: (m: NewMessage) => void;
}

/** Was einer Figur aus diesem Wurf zusteht. */
interface Due {
  tokenId: string;
  sig: string;
  parts: DamagePart[] | null;
}

/** Buchen ändert selbst Würfe (Vermerke am Angriff): so oft höchstens nachsehen. */
const ROUNDS_MAX = 3;

export function setAutoHp(
  { db, rooms, advId }: Pick<BookingCtx, 'db' | 'rooms' | 'advId'>,
  adv: AdventureRow,
  mode: AutoHpMode,
): void {
  if (adv.autoHp.mode === mode) return;
  const autoHp = { mode, since: Date.now() };
  db.prepare('UPDATE adventures SET auto_hp = ? WHERE id = ?').run(JSON.stringify(autoHp), advId);
  // Was noch wartet, übernimmt die SL.
  db.prepare('UPDATE messages SET booking = 0 WHERE adventure_id = ? AND booking = 1').run(advId);
  rooms.takeRolls(advId);
  rooms.broadcastEntity(advId, 'adventure', toAdventure({ ...adv, autoHp }));
}

/** Feststehende Würfe buchen; `force` = nicht länger auf Reaktionen warten (Zugwechsel). */
export function bookSettled(ctx: BookingCtx, force = false): void {
  for (let i = 0; i < ROUNDS_MAX; i++) {
    const ids = openRolls(ctx);
    if (!ids.length) return;
    const waiting = force ? new Set<string>() : waitingMobs(ctx, ids);
    for (const id of ids) bookRoll(ctx, id, force, waiting);
  }
}

/** Wartende und seit dem letzten Mal geänderte Würfe, der älteste zuerst. */
function openRolls({ db, rooms, advId }: BookingCtx): string[] {
  const touched = rooms.takeRolls(advId);
  const pending = db
    .prepare('SELECT 1 FROM messages WHERE adventure_id = ? AND booking = 1 LIMIT 1')
    .get(advId);
  if (!touched.length && !pending) return [];
  const auto = getAdventure(db, advId)?.autoHp;
  if (!auto || auto.mode === 'off') return [];
  const rows = db
    .prepare(
      `SELECT id FROM messages WHERE adventure_id = ? AND created_at >= ?
       AND (booking = 1 OR id IN (SELECT value FROM json_each(?))) ORDER BY rowid`,
    )
    .all(advId, auto.since, JSON.stringify(touched)) as { id: string }[];
  return rows.map((r) => r.id);
}

function load({ db, advId }: BookingCtx, id: string): { m: Message; booked: Bookings } | null {
  const row = db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, advId) as Row | undefined;
  return row ? { m: toMessage(row), booked: parseJson<Bookings>(row['booked'], {}) } : null;
}

const combatOf = ({ db, advId }: BookingCtx): Combat => getAdventure(db, advId)!.combat;

/** Gruppen, in denen noch jemand reagieren kann: Schild gilt auch gegen ihre späteren Angriffe. */
function waitingMobs(ctx: BookingCtx, ids: readonly string[]): Set<string> {
  const mobs = new Set(ids.flatMap((id) => load(ctx, id)?.m.attack?.mob?.id ?? []));
  const combat = combatOf(ctx);
  return new Set(
    [...mobs].filter((id) => mobMessages(ctx, id).some((m) => openReactions(m, combat).length > 0)),
  );
}

const waits = (m: Message, combat: Combat, force: boolean, mobs: ReadonlySet<string>): boolean =>
  // Der KO-Rettungswurf gegen den Gegenzauber wird gewürfelt, darauf ist immer zu warten.
  !!m.reactions?.saving ||
  (!force && (openReactions(m, combat).length > 0 || mobs.has(m.attack?.mob?.id ?? '')));

function bookRoll(ctx: BookingCtx, id: string, force: boolean, mobs: ReadonlySet<string>): void {
  const found = load(ctx, id);
  const adv = getAdventure(ctx.db, ctx.advId);
  if (!found || !adv) return;
  const { m } = found;
  const wait = waits(m, adv.combat, force, mobs);
  ctx.db.prepare('UPDATE messages SET booking = ? WHERE id = ?').run(wait ? 1 : 0, id);
  if (wait) return;
  const due = dueOf(m);
  const left = takeBack(ctx, m, withoutIdle(found.booked, due), due);
  // Zurücknehmen ändert auch den Wurf (Heilung wieder offen).
  const now = load(ctx, id)?.m ?? m;
  const fresh = due.flatMap((x) => {
    if (left[x.tokenId]) return [];
    const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    return t && (adv.autoHp.mode === 'all' || !isAlly(ctx, t)) ? [{ ...x, t }] : [];
  });
  const done = groups(ctx, fresh).reduce(
    (sum, group) => ({ ...sum, ...book(ctx, now, group) }),
    left,
  );
  if (done !== found.booked) saveBookings(ctx, id, done);
}

const saveBookings = ({ db }: BookingCtx, id: string, booked: Bookings): void =>
  void db
    .prepare('UPDATE messages SET booked = ? WHERE id = ?')
    .run(Object.keys(booked).length ? JSON.stringify(booked) : null, id);

/** Schaden bzw. Heilung je Ziel, soweit es feststeht. */
function dueOf(m: Message): Due[] {
  // Verdeckte Würfe: Sofort gebucht verriete der Schaden sie, darum entscheidet die SL.
  if (m.hidden) return [];
  if (m.reactions?.countered?.ok) return [];
  if (m.heal) {
    const total = m.roll?.total ?? 0;
    // Einen Vorrat verteilt der Wirkende; außer Reichweite entscheidet die SL.
    if (m.heal.pool || total <= 0) return [];
    return m.heal.targets
      .filter((x) => !x.far)
      .map(({ tokenId }) => ({ tokenId, sig: `+${total}`, parts: null }));
  }
  // Mörk Borg: Ob die Rüstung leidet, gehört zu den Folgen des Treffers.
  const worn = m.attack?.mb?.worn ? 'worn' : '';
  return [...settledDamage(m)].map(([tokenId, parts]) => ({
    tokenId,
    sig: JSON.stringify(parts) + worn,
    parts,
  }));
}

const sigsOf = (due: readonly Due[]): Map<string, string> =>
  new Map(due.map((x) => [x.tokenId, x.sig]));

/** Was ohne Wirkung blieb, zählt nur, solange der Wurf derselbe ist. */
function withoutIdle(booked: Bookings, due: readonly Due[]): Bookings {
  const sigs = sigsOf(due);
  const kept = Object.entries(booked).filter(([id, b]) => !b.idle || sigs.get(id) === b.sig);
  return Object.fromEntries(kept);
}

/** Gebuchtes zurücknehmen, das nicht mehr zum Wurf passt; liefert, was weiter gilt. */
function takeBack(ctx: BookingCtx, m: Message, booked: Bookings, due: readonly Due[]): Bookings {
  if (!Object.keys(booked).length) return booked;
  const live = new Set(appliedDamage(ctx, m.id));
  const sigs = sigsOf(due);
  const stale = new Set(
    Object.entries(booked).flatMap(([tokenId, { id, sig }]) =>
      id && live.has(id) && sigs.get(tokenId) !== sig ? [id] : [],
    ),
  );
  if (!stale.size) return booked;
  const stuck = new Set([...stale].filter((id) => !undone(ctx, id)));
  if (stuck.size) reportStuck(ctx, m);
  return Object.fromEntries(
    Object.entries(booked).flatMap(([tokenId, b]): [string, Booking][] => {
      if (!b.id || !stale.has(b.id)) return [[tokenId, b]];
      // Lässt sich nicht mehr zurücknehmen (Gestalt gewechselt): Die SL übernimmt.
      return stuck.has(b.id) ? [[tokenId, { sig: b.sig }]] : [];
    }),
  );
}

/** Der Wurf hat sich geändert, die Buchung ließ sich aber nicht mehr zurücknehmen. */
function reportStuck(ctx: BookingCtx, m: Message): void {
  const name = m.characterName ?? '?';
  ctx.post({
    kind: 'system',
    text: `Schaden aus dem Wurf von ${name} hat sich geändert, ließ sich aber nicht neu buchen: bitte von Hand anpassen.`,
    i18n: { key: 'logAutoHpStuck', params: { name } },
    roll: null,
    hidden: true,
    characterName: null,
    target: null,
  });
}

const undone = (ctx: BookingCtx, messageId: string): boolean =>
  attempt(() => ctx.run({ type: 'hp.undo', messageId }));

/** Ging es? Was die Regeln ablehnen, bleibt der SL überlassen; alles andere ist ein Fehler. */
function attempt(run: () => void): boolean {
  try {
    run();
    return true;
  } catch (err) {
    if (err instanceof ActionError) return false;
    throw err;
  }
}

type Target = Due & { t: Token };

/**
 * Gleicher Betrag = ein Eintrag im Protokoll, wie von Hand. Spielerfiguren stehen für sich: Ihr
 * Rettungswurf kann sich noch ändern, das soll die übrigen nicht berühren.
 */
function groups(ctx: BookingCtx, list: readonly Target[]): Target[][] {
  const out = new Map<string, Target[]>();
  for (const x of list) {
    const key = ownerOf(ctx, x.t) ? x.tokenId : x.sig;
    out.set(key, [...(out.get(key) ?? []), x]);
  }
  return [...out.values()];
}

/** Kann diese Figur das jetzt noch treffen bzw. heilen? */
function open(ctx: BookingCtx, m: Message, { t, parts }: Target): boolean {
  // Frisch gelesen: Ein früherer Treffer kann sie gefällt oder entfernt haben.
  const now = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId);
  if (!now || (now.hp === null && now.hpMax === null)) return false;
  // Hat die SL hier schon selbst gebucht (oder das wieder zurückgenommen), bleibt es bei ihr.
  if (touchedByHand(ctx, m.id, t.id)) return false;
  if (!parts) return !m.heal?.targets.find((x) => x.tokenId === t.id)?.done;
  // Gruppenangriff: Ob weiter auf Gefallene eingeschlagen wird, entscheidet die SL.
  return !(m.attack?.mob && now.hp === 0);
}

function book(ctx: BookingCtx, m: Message, group: readonly Target[]): Bookings {
  const targets = group.filter((x) => open(ctx, m, x));
  const [first] = targets;
  const ids = targets.map((x) => x.tokenId);
  if (first) {
    const { parts } = first;
    if (parts) attempt(() => ctx.run(damageOf(m.id, ids, parts)));
    // Jede für sich: Ein totes Ziel hält die Heilung der anderen nicht auf.
    else
      ids.forEach((id) =>
        attempt(() => ctx.run({ type: 'heal.apply', messageId: m.id, tokenIds: [id] })),
      );
  }
  const entries = group.map(({ tokenId, sig }): [string, Booking] => {
    if (!ids.includes(tokenId)) return [tokenId, { sig }];
    const id = appliedDamage(ctx, m.id, tokenId)[0];
    return [tokenId, { sig, ...(id ? { id } : { idle: true as const }) }];
  });
  // Gruppenangriff ohne Wirkung (immun): erledigt, sonst bliebe der Treffer offen stehen.
  if (first && m.attack?.mob && !entries.some(([, b]) => b.id)) settleMob(ctx, m.id);
  return Object.fromEntries(entries);
}

function settleMob(ctx: BookingCtx, id: string): void {
  const now = load(ctx, id)?.m;
  const broadcast = (m: Message) => ctx.rooms.broadcastMessage(ctx.advId, m);
  if (now) retag({ ...ctx, broadcast }, now, { settled: true });
}

function damageOf(source: string, ids: string[], parts: readonly DamagePart[]): ClientMessage {
  const capped = parts.map((p) => ({ ...p, amount: Math.min(p.amount, TOKEN_HP_MAX) }));
  const [main, ...extra] = capped;
  return {
    type: 'token.hpDelta',
    ids,
    delta: -main!.amount,
    source,
    ...(main!.damageType ? { damageType: main!.damageType } : {}),
    ...(extra.length ? { extra } : {}),
  };
}
