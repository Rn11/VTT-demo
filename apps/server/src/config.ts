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
  maxImportBytes: number;
  /** Welchen Proxys X-Forwarded-For geglaubt wird (Fastify trustProxy). */
  trustProxy: boolean | string[];
  /** Tägliche Datenbank-Sicherung; null = aus. */
  backup: { dir: string; keepDaily: number; keepWeekly: number } | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const root = path.resolve(import.meta.dirname, '../../..');
  const dataDir = path.resolve(env.DATA_DIR ?? path.join(root, 'data'));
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
    maxImportBytes: 500 * 1024 * 1024,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    backup: backupOn
      ? {
          dir: path.resolve(env.BACKUP_DIR ?? path.join(dataDir, 'backups')),
          keepDaily: Math.max(1, intOr(env.BACKUP_KEEP_DAYS, 7)),
          keepWeekly: Math.max(0, intOr(env.BACKUP_KEEP_WEEKS, 4)),
        }
      : null,
  };
}

function intOr(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Standard: nur Proxys aus privaten Netzen (Docker, localhost) dürfen die Client-IP setzen.
 * `TRUST_PROXY=all` vertraut jedem, `off` keinem, sonst kommagetrennte Adressen/CIDRs.
 */
function parseTrustProxy(value: string | undefined): boolean | string[] {
  if (value === 'all') return true;
  if (value === 'off') return false;
  if (value)
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  return ['loopback', 'linklocal', 'uniquelocal'];
}
