import { sessionOver, type Session } from '@vtt/shared';

const MINUTE_MS = 60_000;

/** Zeitpunkt für `<input type="datetime-local">` in der Zeitzone des Geräts. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * MINUTE_MS).toISOString().slice(0, 16);
}

/** Eingabe `2027-01-15T19:30` als Ortszeit lesen; null = leer oder ungültig. */
export function fromLocalInput(value: string): number | null {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
}

const SUGGEST_HOUR = 19;
const SUGGEST_DAYS = 7;

/** Vorschlag für einen neuen Termin: in einer Woche um 19 Uhr. */
export function suggestStart(now: number): number {
  const d = new Date(now);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + SUGGEST_DAYS,
    SUGGEST_HOUR,
  ).getTime();
}

/** Spieler hat auf den anstehenden Termin noch nicht geantwortet. */
export function needsAnswer(
  s: Session | null,
  me: { role: string; playerId: string | null; spectator?: boolean } | null,
  now: number,
): boolean {
  if (!s || me?.role !== 'player' || !me.playerId || me.spectator) return false;
  return !sessionOver(s, now) && !s.answers[me.playerId];
}
