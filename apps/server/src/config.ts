import path from 'node:path';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** Ordner mit dem gebauten Client (nur in Produktion). */
  clientDir: string | null;
  production: boolean;
  maxImageBytes: number;
  maxAudioBytes: number;
  /** Animierte Karten/Figuren (WebM, MP4); unter der Grenze je Datei beim Import. */
  maxVideoBytes: number;
  /** PDF-Handouts. */
  maxPdfBytes: number;
  maxImportBytes: number;
  /** Welchen Proxys X-Forwarded-For geglaubt wird (Fastify trustProxy). */
  trustProxy: boolean | string[];
  /** Tägliche Datenbank-Sicherung; null = aus. */
  backup: { dir: string; keepDaily: number; keepWeekly: number } | null;
  /** Entwickler-Modus (`VTT_DEBUG=1`): ausführliche Logs, `/api/debug/state` für die SL. */
  debug: boolean;
  /** pino-Level der Server-Logs (`LOG_LEVEL`). */
  logLevel: LogLevel;
}

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const isLogLevel = (v: string | undefined): v is LogLevel =>
  (LOG_LEVELS as readonly string[]).includes(v ?? '');

/** Explizites `LOG_LEVEL` gewinnt; sonst Debug → debug, Produktion → warn, Entwicklung → error. */
function pickLogLevel(env: NodeJS.ProcessEnv, production: boolean, debug: boolean): LogLevel {
  if (isLogLevel(env.LOG_LEVEL)) return env.LOG_LEVEL;
  if (debug) return 'debug';
  return production ? 'warn' : 'error';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const root = path.resolve(import.meta.dirname, '../../..');
  const dataDir = path.resolve(env.DATA_DIR ?? path.join(root, 'data'));
  const debug = ['1', 'on', 'true'].includes(env.VTT_DEBUG ?? '');
  const backupOn = (env.BACKUP ?? (production ? 'on' : 'off')) !== 'off';
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? (production ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    clientDir: production
      ? path.resolve(env.CLIENT_DIR ?? path.join(root, 'apps/client/dist'))
      : null,
    production,
    maxImageBytes: 30 * 1024 * 1024,
    maxAudioBytes: 60 * 1024 * 1024,
    maxVideoBytes: 60 * 1024 * 1024,
    maxPdfBytes: 60 * 1024 * 1024,
    maxImportBytes: 500 * 1024 * 1024,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    backup: backupOn
      ? {
          dir: path.resolve(env.BACKUP_DIR ?? path.join(dataDir, 'backups')),
          keepDaily: Math.max(1, intOr(env.BACKUP_KEEP_DAYS, 7)),
          keepWeekly: Math.max(0, intOr(env.BACKUP_KEEP_WEEKS, 4)),
        }
      : null,
    debug,
    logLevel: pickLogLevel(env, production, debug),
  };
}

function intOr(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Standard: nur ein Proxy auf demselben Rechner (localhost) darf die Client-IP setzen.
 * Private Netze (Docker-Brücke) zählen nicht mehr automatisch: bei direkt veröffentlichtem
 * Port sähe der Server dort jeden Besucher als „Proxy“, und gefälschte X-Forwarded-For-Köpfe
 * würden die Login-Bremse aushebeln. Die Compose-Vorlagen mit Caddy/nginx setzen
 * `TRUST_PROXY=uniquelocal` selbst. `all` vertraut jedem, `off` keinem, sonst Adressen/CIDRs.
 */
function parseTrustProxy(value: string | undefined): boolean | string[] {
  if (value === 'all') return true;
  if (value === 'off') return false;
  if (value)
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  return ['loopback'];
}
