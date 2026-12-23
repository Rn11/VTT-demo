import { randomInt } from 'node:crypto';
import type { SeatReturn } from '@vtt/shared';
import { newId } from './db';

/**
 * „Zurück an den Tisch“ (#201): Wer mit neuem Gerät kommt, fragt mit seinem Namen an, der Besitzer
 * des Abenteuers wählt den Platz und bestätigt. Der Server vergleicht den Namen bewusst mit nichts:
 * Der Anfragende erfährt vor der Bestätigung nicht, ob es den Platz gibt. Nur im Speicher; nach
 * einem Neustart fragt man noch einmal.
 */

export const RETURN_COOKIE_PREFIX = 'vtt_r_';
export const returnCookie = (adventureId: string) => `${RETURN_COOKIE_PREFIX}${adventureId}`;
export const RETURN_MS = 10 * 60_000;
/** Offene Anfragen je Abenteuer und je Absender (IP), damit niemand die Leiste der SL flutet. */
export const MAX_RETURNS = 20;
export const MAX_RETURNS_PER_SOURCE = 5;

interface Entry {
  readonly adventureId: string;
  readonly source: string;
  readonly item: SeatReturn;
  readonly expiresAt: number;
  /** Bestätigter Platz; `null` = wartet. */
  readonly playerId: string | null;
}

export class SeatReturns {
  /** Schlüssel ist das Geheimnis des anfragenden Geräts (Cookie). */
  private entries = new Map<string, Entry>();

  /** Neue Anfrage; ersetzt die frühere desselben Geräts. `null` = zu viele offene. */
  ask(
    adventureId: string,
    name: string,
    source: string,
    previous?: string,
    now = Date.now(),
  ): { secret: string; code: string } | null {
    this.withdraw(adventureId, previous);
    const open = this.waiting(adventureId, now);
    if (open.length >= MAX_RETURNS) return null;
    if (open.filter((e) => e.source === source).length >= MAX_RETURNS_PER_SOURCE) return null;
    const secret = newId(32);
    const item = { id: newId(), name, code: String(randomInt(100, 1000)) };
    const expiresAt = now + RETURN_MS;
    this.entries.set(secret, { adventureId, source, item, expiresAt, playerId: null });
    return { secret, code: item.code };
  }

  private waiting(adventureId: string, now: number): Entry[] {
    return [...this.entries.values()].filter(
      (e) => e.adventureId === adventureId && e.playerId === null && e.expiresAt > now,
    );
  }

  /** Offene Anfragen für die Spielleitung. */
  list(adventureId: string, now = Date.now()): SeatReturn[] {
    return this.waiting(adventureId, now).map((e) => e.item);
  }

  /** Bestätigen (Platz) oder ablehnen (`null`). `false` = Anfrage gibt es nicht mehr. */
  decide(adventureId: string, id: string, playerId: string | null, now = Date.now()): boolean {
    for (const [secret, e] of this.entries) {
      if (e.item.id !== id || e.adventureId !== adventureId) continue;
      if (e.playerId !== null || e.expiresAt <= now) return false;
      if (playerId === null) this.entries.delete(secret);
      else this.entries.set(secret, { ...e, playerId, expiresAt: now + RETURN_MS });
      return true;
    }
    return false;
  }

  /**
   * Stand für das anfragende Gerät; `null` = keine, abgelehnt oder abgelaufen (bewusst nicht
   * unterschieden). Bestätigtes bleibt bis zum Ablauf abholbar, falls die Antwort verloren geht.
   */
  check(
    adventureId: string,
    secret: string | undefined,
    now = Date.now(),
  ): { code: string; playerId: string | null } | null {
    const e = secret ? this.entries.get(secret) : undefined;
    if (!e || e.adventureId !== adventureId || e.expiresAt <= now) return null;
    return { code: e.item.code, playerId: e.playerId };
  }

  withdraw(adventureId: string, secret: string | undefined): void {
    if (secret && this.entries.get(secret)?.adventureId === adventureId)
      this.entries.delete(secret);
  }

  /** Alle Anfragen eines Abenteuers verwerfen (neuer Einladungslink, gelöscht). */
  clear(adventureId: string): void {
    for (const [secret, e] of this.entries)
      if (e.adventureId === adventureId) this.entries.delete(secret);
  }

  /** Abgelaufenes löschen; liefert die Abenteuer, deren offene Anfragen sich dadurch ändern. */
  sweep(now = Date.now()): string[] {
    const changed = new Set<string>();
    for (const [secret, e] of this.entries) {
      if (e.expiresAt > now) continue;
      this.entries.delete(secret);
      if (e.playerId === null) changed.add(e.adventureId);
    }
    return [...changed];
  }
}
