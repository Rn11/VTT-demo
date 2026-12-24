import {
  ABSENT,
  absentOwners,
  GM_STANDS_IN,
  jointEyes,
  SESSION_GAP_MS,
  standInOf,
  type ClientMessage,
  type Player,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import type { Db } from './db';
import { getOne, toPlayer } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/**
 * Vertretung (#209, Grundlagen in shared/standIn.ts). Zwei Regeln halten sie dicht:
 * - Besitz ändert sich nie. Ob ein Spieler handeln darf, fragt überall `owns`, nie ein Vergleich.
 * - Geflüstertes, Handouts und eigene Würfe hängen an der Spieler-ID selbst und bleiben beim Besitzer.
 */

type Acting = Extract<Viewer, { role: 'player' }>;

/** Gehört das diesem Spieler, oder vertritt er gerade den Besitzer? */
export const owns = (v: Viewer, ownerId: string | null | undefined): boolean =>
  v.role === 'player' &&
  !!ownerId &&
  (ownerId === v.playerId || v.standsFor?.includes(ownerId) === true);

/** Für wen der Spieler handelt: er selbst und alle, die er vertritt. */
export const actingIds = (v: Acting): string[] => [v.playerId, ...(v.standsFor ?? [])];

/** Dasselbe als „Augen“ für Sicht und Bewegung (`seesThrough`). */
export const actingEyes = (v: Acting): string => jointEyes(actingIds(v));

/** Dem Vertreter gehört es für den Abend: So behandelt es sein Browser wie Eigenes. */
export function asOwn<T extends { ownerPlayerId: string | null; standInFor?: string }>(
  v: Acting,
  item: T,
): T {
  const owner = item.ownerPlayerId;
  return owner && v.standsFor?.includes(owner)
    ? { ...item, ownerPlayerId: v.playerId, standInFor: owner }
    : item;
}

/**
 * Unter wessen Namen etwas Bleibendes (Zauberfläche, magische Dunkelheit) auf der Karte liegt: Was ein
 * Vertreter mit einem Bogen wirkt, gehört dessen Besitzer und geht nach der Vertretung an ihn zurück.
 */
export const authorFor = (v: Viewer, sheetOwner: string | null | undefined): string =>
  v.role === 'gm' ? 'gm' : sheetOwner && owns(v, sheetOwner) ? sheetOwner : v.playerId;

/** Spieler, die `playerId` gerade vertritt (Feld für den Betrachter, leer = fehlt). */
export function standsForField(
  db: Db,
  advId: string,
  playerId: string,
): { standsFor?: readonly string[] } {
  const rows = db
    .prepare('SELECT id FROM players WHERE adventure_id = ? AND absence = ? AND id <> ?')
    .all(advId, playerId, playerId) as { id: string }[];
  return rows.length ? { standsFor: rows.map((r) => String(r.id)) } : {};
}

/** Vertreter je Besitzer (nur Mitspieler, nicht die SL). */
export function standIns(db: Db, advId: string): ReadonlyMap<string, string> {
  const rows = db
    .prepare('SELECT * FROM players WHERE adventure_id = ? AND absence IS NOT NULL')
    .all(advId) as Record<string, unknown>[];
  return new Map(
    rows.map(toPlayer).flatMap((p) => {
      const by = standInOf(p);
      return by ? [[p.id, by] as const] : [];
    }),
  );
}

/** Spieler, deren Charaktere heute niemand spielt. */
export function absentIds(db: Db, advId: string): ReadonlySet<string> {
  const rows = db
    .prepare('SELECT * FROM players WHERE adventure_id = ? AND absence IS NOT NULL')
    .all(advId) as Record<string, unknown>[];
  return absentOwners(rows.map(toPlayer));
}

type Ctx = { db: Db; rooms: Rooms; advId: string };

function save(ctx: Ctx, p: Player, absence: string | null): void {
  ctx.db
    .prepare(
      'UPDATE players SET absence = ?, absence_played_at = NULL WHERE id = ? AND adventure_id = ?',
    )
    .run(absence, p.id, ctx.advId);
  const after = getOne(ctx.db, 'players', toPlayer, p.id, ctx.advId);
  if (after) ctx.rooms.broadcastEntity(ctx.advId, 'player', after);
}

/** Wer `playerId` als Vertreter hatte, ist jetzt unvertreten (er fehlt selbst, sieht nur zu, ist weg). */
export function releaseStandIn(ctx: Ctx, playerId: string): void {
  const held = [...standIns(ctx.db, ctx.advId)].filter(([, by]) => by === playerId);
  for (const [id] of held) {
    const p = getOne(ctx.db, 'players', toPlayer, id, ctx.advId);
    if (p) save(ctx, p, ABSENT);
  }
  if (held.length) ctx.rooms.refreshStandIns(ctx.advId);
}

/** Sitzen gerade SL und mindestens ein Mitspieler am Tisch? Zuschauer (Fernseher) bleiben oft an. */
function isPlaying(db: Db, rooms: Rooms, advId: string): boolean {
  const online = rooms.online(advId);
  if (!online.includes('gm')) return false;
  const players = db
    .prepare('SELECT id FROM players WHERE adventure_id = ? AND spectator = 0')
    .all(advId) as { id: string }[];
  return players.some((p) => online.includes(p.id));
}

/**
 * „Heute“ endet mit dem Abend: Hat die Abwesenheit an einem Spielabend gegolten und war der Tisch danach
 * so lange leer, dass der nächste Abend beginnt, ist der Spieler wieder da. Vorab Eingestelltes wartet
 * auf seinen Abend. Nur die SL liest es: Ein offener Eintrag um Mitternacht zählte als eigene Sitzung.
 */
export function endAbsences(
  db: Db,
  rooms: Rooms,
  now: number,
  ctxFor: (advId: string) => (Ctx & { post: (m: NewMessage) => void }) | null,
): void {
  const rows = db
    .prepare(
      `SELECT id, adventure_id AS adv, name, absence_played_at AS played FROM players
       WHERE absence IS NOT NULL ORDER BY adventure_id, created_at`,
    )
    .all() as { id: string; adv: string; name: string; played: number | null }[];
  for (const advId of new Set(rows.map((r) => r.adv))) {
    const mine = rows.filter((r) => r.adv === advId);
    const over = mine.filter((r) => r.played !== null && now - Number(r.played) >= SESSION_GAP_MS);
    const ctx = over.length ? ctxFor(advId) : null;
    if (ctx) {
      for (const r of over) {
        const p = getOne(db, 'players', toPlayer, r.id, advId);
        if (!p) continue;
        save(ctx, p, null);
        ctx.post({
          ...noteOf(ctx, p.name, null),
          text: `Neuer Abend: ${p.name} gilt wieder als da.`,
          i18n: { key: 'logStandInOver', params: { name: p.name } },
          hidden: true,
        });
      }
      rooms.refreshStandIns(advId);
    }
    if (isPlaying(db, rooms, advId))
      db.prepare(
        'UPDATE players SET absence_played_at = ? WHERE adventure_id = ? AND absence IS NOT NULL',
      ).run(now, advId);
  }
}

/** Die SL darf alles, der Besitzer ist wieder da, sein Vertreter gibt ab. */
function mayChange(v: Viewer, p: Player, absence: string | null): boolean {
  if (v.role === 'gm') return true;
  if (p.id === v.playerId) return absence === null;
  return standInOf(p) === v.playerId && absence === ABSENT;
}

/** Vertreter sind Mitspieler, die selbst da sind und mehr als zusehen. */
function requireStandIn(ctx: Ctx, p: Player, absence: string): void {
  const by = getOne(ctx.db, 'players', toPlayer, absence, ctx.advId);
  if (!by) throw new ActionError('notFound', { what: 'player' });
  if (by.id === p.id || by.spectator || by.absence) throw new ActionError('standInUnfit');
}

/** Eintrag im Protokoll: Alle sollen wissen, wer heute für wen spielt. */
function noteOf(ctx: Ctx, name: string, absence: string | null): NewMessage {
  const by = absence && getOne(ctx.db, 'players', toPlayer, absence, ctx.advId)?.name;
  const [key, text] =
    absence === null
      ? ['logStandInBack', `${name} ist wieder da.`]
      : absence === ABSENT
        ? ['logStandInOut', `${name} ist heute nicht dabei.`]
        : by
          ? ['logStandInBy', `${by} spielt heute für ${name} mit.`]
          : ['logStandInGm', `Die Spielleitung spielt heute für ${name} mit.`];
  return {
    kind: 'system',
    text,
    i18n: { key, params: by ? { name, by } : { name } },
    roll: null,
    hidden: false,
    characterName: null,
    target: null,
  };
}

export function setAbsence(
  ctx: Ctx & { viewer: Viewer; post: (m: NewMessage) => void },
  msg: Extract<ClientMessage, { type: 'player.absence' }>,
): void {
  const { absence } = msg;
  const p = getOne(ctx.db, 'players', toPlayer, msg.id, ctx.advId);
  // Fremde und unbekannte Plätze klingen für Spieler gleich.
  if (p ? !mayChange(ctx.viewer, p, absence) : ctx.viewer.role !== 'gm')
    throw new ActionError('forbidden');
  if (!p) throw new ActionError('notFound', { what: 'player' });
  if ((p.absence ?? null) === absence) return;
  if (absence !== null && absence !== ABSENT && absence !== GM_STANDS_IN)
    requireStandIn(ctx, p, absence);
  save(ctx, p, absence);
  // Wer selbst fehlt, vertritt niemanden mehr.
  if (absence !== null) releaseStandIn(ctx, p.id);
  ctx.rooms.refreshStandIns(ctx.advId);
  ctx.post(noteOf(ctx, p.name, absence));
}
