import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { BackupStatus, ErrorCode } from '@vtt/shared';
import { GM_COOKIE, checkPassword, isFirstGm, type Gm } from './auth';
import type { DailyBackups } from './backup';
import type { Db } from './db';
import { TICKET_MS, type FullBackups } from './fullBackup';
import { enforce, type RateLimiter } from './security';

const TICKET_COOKIE = 'vtt_backup';
const DOWNLOAD_PATH = '/api/backup/file';
/** Angehaltene Downloads enden dann: Sonst bliebe die Kopie liegen und sperrte jede weitere Vollsicherung. */
const STALLED_MS = 5 * 60_000;
const TICKET_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'strict' as const,
  path: DOWNLOAD_PATH,
  secure: 'auto' as const,
};

const passwordBody = z.object({ password: z.string().min(1).max(200) });

export interface BackupRouteDeps {
  db: Db;
  /** Null: tägliche Sicherung ist ausgeschaltet. */
  daily: DailyBackups | null;
  full: FullBackups;
  /** Dieselbe Bremse wie „Passwort ändern“, je Konto. */
  passwordLimit: RateLimiter;
  requireGm: (req: FastifyRequest) => Gm;
  fail: (status: number, code: ErrorCode) => never;
}

/** Sicherungen auf der Übersicht: Die Datei enthält alle Abenteuer aller Konten, also nur für das erste Konto. */
export function registerBackupRoutes(app: FastifyInstance, deps: BackupRouteDeps): void {
  const { db, daily, full, passwordLimit, requireGm, fail } = deps;

  const requireFirstGm = (req: FastifyRequest): Gm => {
    const gm = requireGm(req);
    return isFirstGm(db, gm.id) ? gm : fail(403, 'backupFirstGmOnly');
  };

  const status = (): BackupStatus => ({
    daily: daily && { lastAt: daily.lastAt(), failedAt: daily.failedAt() },
    fullAt: full.lastAt(),
    fullActive: full.active,
  });

  app.get('/api/backup', async (req) => ({
    backup: isFirstGm(db, requireGm(req).id) ? status() : null,
  }));

  /** Passwort prüfen und Datenbank kopieren; abgeholt wird die Datei gleich danach mit dem Ticket im Cookie. */
  app.post('/api/backup', async (req, reply) => {
    const gm = requireFirstGm(req);
    const parsed = passwordBody.safeParse(req.body);
    if (!parsed.success) return fail(400, 'invalidInput');
    const key = `password|${gm.id}`;
    enforce(passwordLimit, key);
    if (!(await checkPassword(db, gm.id, parsed.data.password))) fail(403, 'passwordIncorrect');
    // Während des Rechnens könnte die Sitzung beendet worden sein.
    requireFirstGm(req);
    passwordLimit.clear(key);
    let result: ReturnType<FullBackups['prepare']>;
    try {
      result = full.prepare(req.cookies[GM_COOKIE]!);
    } catch (err) {
      app.log.error({ err }, 'Vollsicherung fehlgeschlagen');
      return fail(500, 'backupFailed');
    }
    if (result === 'busy') return fail(409, 'backupRunning');
    reply.setCookie(TICKET_COOKIE, result.ticket, {
      ...TICKET_COOKIE_OPTS,
      maxAge: TICKET_MS / 1000,
    });
    return { path: DOWNLOAD_PATH };
  });

  // Ohne HEAD: Das würde das Ticket verbrauchen, ohne etwas zu liefern.
  app.get(DOWNLOAD_PATH, { exposeHeadRoute: false }, async (req, reply) => {
    requireFirstGm(req);
    const download = full.open(req.cookies[GM_COOKIE]!, req.cookies[TICKET_COOKIE] ?? '');
    if (!download) return fail(403, 'backupExpired');
    reply.raw.once('close', () => download.end(reply.raw.writableFinished));
    reply.raw.setTimeout(STALLED_MS, () => reply.raw.destroy());
    const stamp = new Date()
      .toISOString()
      .replace(/\.\d+Z$/, 'Z')
      .replaceAll(':', '');
    reply.clearCookie(TICKET_COOKIE, TICKET_COOKIE_OPTS);
    reply.header('Cache-Control', 'private, no-store');
    reply.header('Content-Type', 'application/gzip');
    reply.header('Content-Disposition', `attachment; filename="spieltisch-${stamp}.tar.gz"`);
    return reply.send(download.archive);
  });
}
