import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db';
import { newId, tx } from './db';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const GM_COOKIE = 'vtt_gm';
export const PLAYER_COOKIE_PREFIX = 'vtt_p_';
export const playerCookie = (adventureId: string) => `${PLAYER_COOKIE_PREFIX}${adventureId}`;
const SESSION_DAYS = 60;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt:${salt.toString('base64')}:${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split(':');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

export interface Gm {
  id: string;
  name: string;
}

export function gmCount(db: Db): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM gm_users').get() as { n: number };
  return Number(r.n);
}

/**
 * Zuerst angelegtes Konto: Wer den Spieltisch eingerichtet hat, darf an die Vollsicherung.
 * Nach Reihenfolge des Anlegens, nicht nach Uhrzeit: Die Uhr des Servers kann nachgehen.
 */
export function isFirstGm(db: Db, gmId: string): boolean {
  const r = db.prepare('SELECT id FROM gm_users ORDER BY rowid LIMIT 1').get() as
    { id: string } | undefined;
  return r?.id === gmId;
}

/**
 * Legt eine Spielleitung an. Mit `onlyIfFirst` nur, solange es noch keine gibt: Hash zuerst,
 * dann Prüfen und Einfügen ohne `await` dazwischen – zwei gleichzeitige Einrichtungen
 * können so nicht beide durchkommen.
 */
export async function createGm(
  db: Db,
  name: string,
  password: string,
  onlyIfFirst = false,
): Promise<{ gm: Gm; hash: string } | null> {
  const hash = await hashPassword(password);
  if (onlyIfFirst && gmCount(db) > 0) return null;
  const id = newId();
  db.prepare('INSERT INTO gm_users (id, name, pass_hash, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    name,
    hash,
    Date.now(),
  );
  return { gm: { id, name }, hash };
}

/** Abgelaufene Sitzungen löschen (beim Start und stündlich). */
export function purgeSessions(db: Db, now = Date.now()): number {
  const r = db
    .prepare('DELETE FROM sessions WHERE created_at < ?')
    .run(now - SESSION_DAYS * 86_400_000);
  return Number(r.changes);
}

/** Prüft Name und Passwort und öffnet eine Sitzung; null, wenn etwas nicht stimmt. */
export async function loginGm(
  db: Db,
  name: string,
  password: string,
): Promise<{ gm: Gm; token: string } | null> {
  const r = db.prepare('SELECT id, name, pass_hash FROM gm_users WHERE name = ?').get(name) as
    { id: string; name: string; pass_hash: string } | undefined;
  // Auch bei unbekanntem Namen hashen, damit die Antwortzeit nichts verrät.
  const ok = await verifyPassword(
    password,
    r?.pass_hash ??
      `scrypt:${randomBytes(16).toString('base64')}:${randomBytes(64).toString('base64')}`,
  );
  if (!r || !ok) return null;
  const token = createSession(db, r.id, r.pass_hash);
  return token ? { gm: { id: String(r.id), name: String(r.name) }, token } : null;
}

/**
 * Neue Sitzung, aber nur, solange der geprüfte Hash noch gilt: Wechselt das Passwort, während eine
 * Anmeldung mit dem alten noch rechnet (auch per Server-Befehl), bekommt sie keine Sitzung mehr.
 */
export function createSession(db: Db, gmId: string, passHash: string): string | null {
  const token = newId(32);
  const r = db
    .prepare(
      'INSERT INTO sessions (token, gm_id, created_at) SELECT ?, id, ? FROM gm_users WHERE id = ? AND pass_hash = ?',
    )
    .run(token, Date.now(), gmId, passHash);
  return Number(r.changes) > 0 ? token : null;
}

/** Beendet alle Sitzungen des Kontos, auf Wunsch bis auf eine. Liefert, wie viele es waren. */
export function endSessions(db: Db, gmId: string, except = ''): number {
  const r = db.prepare('DELETE FROM sessions WHERE gm_id = ? AND token <> ?').run(gmId, except);
  return Number(r.changes);
}

/**
 * Neues Passwort und Ende aller Sitzungen in einem Zug. `expected`: nur, wenn dieser Hash noch gilt.
 * Liefert false, wenn sich das Konto inzwischen geändert hat.
 */
function replacePassword(db: Db, gmId: string, hash: string, expected: string | null): boolean {
  return tx(db, () => {
    const r = db
      .prepare(
        'UPDATE gm_users SET pass_hash = ? WHERE id = ? AND pass_hash = COALESCE(?, pass_hash)',
      )
      .run(hash, gmId, expected);
    if (Number(r.changes) === 0) return false;
    endSessions(db, gmId);
    return true;
  });
}

/**
 * Eigenes Passwort ändern. Alle Sitzungen enden, auch die eigene (ihr Schlüssel könnte kopiert sein);
 * dafür kommt eine neue zurück. Null, wenn das alte Passwort nicht stimmt.
 */
export async function changePassword(
  db: Db,
  gmId: string,
  current: string,
  next: string,
): Promise<string | null> {
  const r = db.prepare('SELECT pass_hash FROM gm_users WHERE id = ?').get(gmId) as
    { pass_hash: string } | undefined;
  if (!r || !(await verifyPassword(current, r.pass_hash))) return null;
  const hash = await hashPassword(next);
  return replacePassword(db, gmId, hash, r.pass_hash) ? createSession(db, gmId, hash) : null;
}

/** Eigenes Passwort zur Bestätigung noch einmal prüfen. */
export async function checkPassword(db: Db, gmId: string, password: string): Promise<boolean> {
  const r = db.prepare('SELECT pass_hash FROM gm_users WHERE id = ?').get(gmId) as
    { pass_hash: string } | undefined;
  return r ? verifyPassword(password, r.pass_hash) : false;
}

/** Vergessenes Passwort neu setzen (nur Server-Befehl, siehe `passwort.ts`); alle Geräte sind abgemeldet. */
export async function resetPassword(db: Db, gmId: string, next: string): Promise<boolean> {
  return replacePassword(db, gmId, await hashPassword(next), null);
}

export function deleteSession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function gmFromSession(db: Db, token: string | undefined): Gm | null {
  if (!token) return null;
  const r = db
    .prepare(
      'SELECT g.id, g.name, s.created_at FROM sessions s JOIN gm_users g ON g.id = s.gm_id WHERE s.token = ?',
    )
    .get(token) as { id: string; name: string; created_at: number } | undefined;
  if (!r) return null;
  if (Date.now() - Number(r.created_at) > SESSION_DAYS * 86_400_000) {
    deleteSession(db, token);
    return null;
  }
  return { id: String(r.id), name: String(r.name) };
}

export interface PlayerSession {
  id: string;
  name: string;
  adventureId: string;
  spectator: boolean;
}

export function playerFromToken(
  db: Db,
  adventureId: string,
  token: string | undefined,
): PlayerSession | null {
  if (!token) return null;
  const r = db
    .prepare(
      'SELECT id, name, adventure_id, spectator FROM players WHERE token = ? AND adventure_id = ?',
    )
    .get(token, adventureId) as
    { id: string; name: string; adventure_id: string; spectator: number } | undefined;
  return r
    ? {
        id: String(r.id),
        name: String(r.name),
        adventureId: String(r.adventure_id),
        spectator: Boolean(r.spectator),
      }
    : null;
}

/** Einfache Cookie-Auswertung für den WebSocket-Handshake. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}
