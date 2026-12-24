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
    .prepare('UPDATE players SET absence = ? WHERE id = ? AND adventure_id = ?')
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

/** So viele offene Würfe machen einen Abend aus: Ein einzelner Stufenaufstieg zählt nicht. */
const EVENING_ROLLS = 3;

/** Abwesende, seit deren Eintrag ein Abend gespielt wurde, der schon zu Ende ist. */
const PLAYED_SINCE = `
  SELECT p.id, p.adventure_id AS adv FROM players p
  JOIN messages m ON m.adventure_id = p.adventure_id AND m.created_at > p.absence_at
  WHERE p.absence IS NOT NULL AND m.roll IS NOT NULL AND m.hidden = 0 AND m.whisper_to IS NULL
  GROUP BY p.id HAVING COUNT(*) >= ? AND MAX(m.created_at) <= ?
  ORDER BY p.adventure_id, p.created_at`;

/**
 * „Heute“ endet mit dem Abend: Wurde seit dem Eintragen gespielt (offene Würfe) und ist der letzte Wurf
 * so lange her, dass der nächste Abend beginnt, ist der Spieler wieder da. Vorab Eingestelltes wartet
 * auf seinen Abend. Nur die SL liest es: Ein offener Eintrag um Mitternacht zählte als eigene Sitzung.
 */
export function endAbsences(
  db: Db,
  rooms: Rooms,
  now: number,
  ctxFor: (advId: string) => (Ctx & { post: (m: NewMessage) => void }) | null,
): void {
  // Aus älteren Versionen ohne Zeitpunkt: gilt ab jetzt.
  db.prepare(
    'UPDATE players SET absence_at = ? WHERE absence IS NOT NULL AND absence_at IS NULL',
  ).run(now);
  const over = db.prepare(PLAYED_SINCE).all(EVENING_ROLLS, now - SESSION_GAP_MS) as {
    id: string;
    adv: string;
  }[];
  for (const advId of new Set(over.map((r) => r.adv))) {
    const ctx = ctxFor(advId);
    if (!ctx) continue;
    for (const { id } of over.filter((r) => r.adv === advId)) {
      const p = getOne(db, 'players', toPlayer, id, advId);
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
  ctx.db.prepare('UPDATE players SET absence_at = ? WHERE id = ?').run(Date.now(), p.id);
  // Wer selbst fehlt, vertritt niemanden mehr.
  if (absence !== null) releaseStandIn(ctx, p.id);
  ctx.rooms.refreshStandIns(ctx.advId);
  ctx.post(noteOf(ctx, p.name, absence));
}
