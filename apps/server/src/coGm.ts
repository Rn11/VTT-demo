import type { CoGm } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { uniquePlayerName } from './repo';

/**
 * Zweite Spielleitung: kommt ohne Konto per Einmal-Link dazu und handelt danach wie die SL.
 * Löschen, Export, Kopie, Einladen und Bibliothek bleiben beim Besitzer (`ownAdventure` in app.ts).
 * Eine Zeile ist entweder offene Einladung (`code`) oder angenommen (`token`).
 */

export const CO_GM_COOKIE_PREFIX = 'vtt_c_';
export const coGmCookie = (adventureId: string) => `${CO_GM_COOKIE_PREFIX}${adventureId}`;
/** Höchstzahl je Abenteuer, offene Einladungen mitgezählt. */
export const MAX_CO_GMS = 5;
const INVITE_MS = 7 * 86_400_000;

/** Schlüssel ihrer Makroleiste und Verbindungen (`viewerKey`). */
export const coGmKey = (id: string): string => `gm:${id}`;

function dropExpired(db: Db, now: number): void {
  db.prepare('DELETE FROM co_gms WHERE code IS NOT NULL AND expires_at <= ?').run(now);
}

export function listCoGms(db: Db, adventureId: string, now = Date.now()): CoGm[] {
  dropExpired(db, now);
  const rows = db
    .prepare(
      'SELECT id, name, code, expires_at FROM co_gms WHERE adventure_id = ? ORDER BY created_at, id',
    )
    .all(adventureId) as { id: string; name: string; code: string | null; expires_at: number }[];
  return rows.map((r) => ({
    id: String(r.id),
    name: r.code === null ? String(r.name) : null,
    expiresAt: r.code === null ? null : Number(r.expires_at),
  }));
}

/** Neue Einladung; `null`, wenn die Höchstzahl erreicht ist. */
export function inviteCoGm(
  db: Db,
  adventureId: string,
  now = Date.now(),
): { id: string; code: string } | null {
  if (listCoGms(db, adventureId, now).length >= MAX_CO_GMS) return null;
  const invite = { id: newId(), code: newId(18) };
  db.prepare(
    'INSERT INTO co_gms (id, adventure_id, code, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(invite.id, adventureId, invite.code, now + INVITE_MS, now);
  return invite;
}

/** Abenteuer einer offenen Einladung. */
export function coGmInvite(db: Db, code: string, now = Date.now()): string | null {
  const r = db
    .prepare('SELECT adventure_id FROM co_gms WHERE code = ? AND expires_at > ?')
    .get(code, now) as { adventure_id: string } | undefined;
  return r ? String(r.adventure_id) : null;
}

/** Einladung einlösen: Der Code verfällt im selben Schritt, in dem der Zugang entsteht. */
export function redeemCoGm(
  db: Db,
  code: string,
  name: string,
  now = Date.now(),
): { adventureId: string; token: string } | null {
  const adventureId = coGmInvite(db, code, now);
  if (!adventureId) return null;
  const token = newId(32);
  const r = db
    .prepare(
      'UPDATE co_gms SET name = ?, token = ?, code = NULL, expires_at = 0 WHERE code = ? AND expires_at > ?',
    )
    .run(uniquePlayerName(db, adventureId, name), token, code, now);
  return Number(r.changes) === 1 ? { adventureId, token } : null;
}

export function coGmFromToken(
  db: Db,
  adventureId: string,
  token: string | undefined,
): { id: string; name: string } | null {
  if (!token) return null;
  const r = db
    .prepare('SELECT id, name FROM co_gms WHERE token = ? AND adventure_id = ?')
    .get(token, adventureId) as { id: string; name: string } | undefined;
  return r ? { id: String(r.id), name: String(r.name) } : null;
}

/** Zugang oder offene Einladung löschen, samt eigener Makroleiste. */
export function removeCoGm(db: Db, adventureId: string, id: string): boolean {
  const r = db.prepare('DELETE FROM co_gms WHERE id = ? AND adventure_id = ?').run(id, adventureId);
  db.prepare('DELETE FROM macro_bars WHERE adventure_id = ? AND viewer = ?').run(
    adventureId,
    coGmKey(id),
  );
  return Number(r.changes) > 0;
}
