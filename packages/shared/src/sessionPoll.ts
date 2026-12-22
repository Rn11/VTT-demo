import { z } from 'zod';
import {
  SESSION_ANSWERS,
  sessionAnswersSchema,
  sessionAt,
  sessionDetailsSchema,
  type SessionAnswer,
} from './schedule';

/**
 * Terminabstimmung (#131, `adventures.session_poll`): die SL schlägt Zeitpunkte vor, Spieler stimmen
 * über jeden ab, die SL übernimmt einen als nächste Sitzung. Alle am Tisch sehen die Stimmen.
 */

export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 5;

export interface PollOption {
  /** Vorgeschlagener Beginn (ms seit 1970, UTC); je Abstimmung eindeutig. */
  at: number;
  /** Stimme je Spieler-ID; fehlt = noch offen. */
  answers: Record<string, SessionAnswer>;
}

export interface SessionPoll {
  minutes: number;
  title: string;
  note: string;
  /** Nach Zeitpunkt sortiert. */
  options: PollOption[];
}

const pollInputSchema = sessionDetailsSchema.extend({
  options: z
    .array(sessionAt)
    .min(POLL_OPTIONS_MIN)
    .max(POLL_OPTIONS_MAX)
    .refine((all) => new Set(all).size === all.length),
});

const pollSchema = sessionDetailsSchema.extend({
  options: z
    .array(z.object({ at: sessionAt, answers: sessionAnswersSchema }))
    .min(1)
    .max(POLL_OPTIONS_MAX),
});

export const sessionPollMessages = [
  /** Nur SL: Abstimmung starten oder ändern. Stimmen zu gebliebenen Zeitpunkten bleiben. */
  z.object({ type: z.literal('schedule.poll.set'), poll: pollInputSchema }),
  /** Nur SL: Abstimmung verwerfen. */
  z.object({ type: z.literal('schedule.poll.clear') }),
  /** Nur SL: Vorschlag als nächste Sitzung übernehmen; Stimmen werden zu Antworten. */
  z.object({ type: z.literal('schedule.poll.pick'), at: sessionAt }),
  /** Nur Spieler: eigene Stimme zu einem Vorschlag. */
  z.object({
    type: z.literal('schedule.poll.vote'),
    at: sessionAt,
    answer: z.enum(SESSION_ANSWERS),
  }),
] as const;

/** Gespeicherte Abstimmung lesen; Unbrauchbares = keine. */
export function normalizeSessionPoll(raw: unknown): SessionPoll | null {
  const r = pollSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * Bester Vorschlag, der noch bevorsteht: meiste Zusagen, dann meiste „Vielleicht“, dann der früheste.
 * Zählt nur Stimmen aus `voters`; ohne Zusage oder „Vielleicht“ gibt es keinen.
 */
export function bestPollOption(
  poll: SessionPoll,
  voters: readonly string[],
  now: number,
): PollOption | null {
  const count = (o: PollOption, answer: SessionAnswer) =>
    voters.filter((id) => o.answers[id] === answer).length;
  const [best] = poll.options
    .filter((o) => o.at > now && count(o, 'yes') + count(o, 'maybe') > 0)
    .sort(
      (a, b) =>
        count(b, 'yes') - count(a, 'yes') || count(b, 'maybe') - count(a, 'maybe') || a.at - b.at,
    );
  return best ?? null;
}
