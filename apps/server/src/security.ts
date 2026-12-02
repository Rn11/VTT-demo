import { CodedError } from '@vtt/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/** Einfaches Rate-Limit im Speicher (feste Zeitfenster pro Schlüssel). */
export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Zählt einen Versuch. Liefert die Wartezeit in Sekunden, wenn das Limit erreicht ist, sonst 0. */
  hit(key: string): number {
    const t = this.now();
    const entry = this.hits.get(key);
    if (!entry || entry.reset <= t) {
      this.hits.set(key, { count: 1, reset: t + this.windowMs });
      if (this.hits.size > 10_000) this.prune(t);
      return 0;
    }
    entry.count += 1;
    return entry.count > this.limit ? Math.ceil((entry.reset - t) / 1000) : 0;
  }

  /** Vergisst einen Schlüssel (z. B. nach erfolgreicher Anmeldung). */
  clear(key: string): void {
    this.hits.delete(key);
  }

  private prune(t: number): void {
    for (const [key, entry] of this.hits) if (entry.reset <= t) this.hits.delete(key);
  }
}

/**
 * Tokeneimer pro Teilnehmer (nicht pro Verbindung): mehrere offene Tabs teilen sich das Budget,
 * sonst ließe sich die WebSocket-Bremse mit zusätzlichen Verbindungen vervielfachen.
 */
/** Wie oft volle Eimer aufgeräumt werden. */
const PRUNE_INTERVAL_MS = 60_000;

export class ActionBudget {
  private buckets = new Map<string, { tokens: number; at: number }>();
  private lastPrune = 0;

  constructor(
    private readonly perSecond = 40,
    private readonly burst = 80,
    private readonly now: () => number = Date.now,
  ) {}

  /** Verbraucht eine Aktion; `false`, wenn das Budget erschöpft ist. */
  take(key: string): boolean {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.burst, at: t };
    b.tokens = Math.min(this.burst, b.tokens + ((t - b.at) / 1000) * this.perSecond);
    b.at = t;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.buckets.set(key, b);
    if (t - this.lastPrune > PRUNE_INTERVAL_MS) this.prune(t);
    return ok;
  }

  private prune(t: number): void {
    this.lastPrune = t;
    // Volle Eimer sind gleichwertig mit „unbekannt“ und dürfen weg.
    for (const [key, b] of this.buckets)
      if (b.tokens + ((t - b.at) / 1000) * this.perSecond >= this.burst) this.buckets.delete(key);
  }
}

export class TooManyRequests extends CodedError {
  constructor(public readonly retryAfter: number) {
    super('tooManyAttempts');
  }
}

/** Wirft `TooManyRequests`, wenn das Limit für diesen Schlüssel überschritten ist. */
export function enforce(limiter: RateLimiter, key: string): void {
  const wait = limiter.hit(key);
  if (wait > 0) throw new TooManyRequests(wait);
}

/** Schlüssel für das Rate-Limit: IPv4-Adresse oder IPv6-/64-Netz (sonst wechselt man einfach die Adresse). */
export function clientKey(req: FastifyRequest): string {
  return ipKey(req.ip);
}

export function ipKey(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // React setzt Inline-Stile über das style-Attribut.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Sicherheits-Header für alle Antworten. HSTS nur, wenn die Anfrage über HTTPS kam. */
export function registerSecurityHeaders(app: FastifyInstance, production: boolean): void {
  app.addHook('onSend', async (req: FastifyRequest, reply: FastifyReply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    // Einladungslinks stehen in der URL: nie als Referrer weitergeben.
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (production) {
      reply.header('Content-Security-Policy', CSP);
      if (req.protocol === 'https') {
        reply.header('Strict-Transport-Security', 'max-age=31536000');
      }
    }
  });
}
