import {
  ROUND_SECONDS,
  clampGameSeconds,
  clockText,
  dateOfDay,
  dawnsBetween,
  normalizeGameTime,
  stepUnit,
  timeParts,
  yearText,
  type ClientMessage,
  type GameTime,
} from '@vtt/shared';
import { parseJson } from './repo';
import { announceEvents, loadCalendar } from './calendar';
import type { ConditionCtx } from './conditions';
import { elapseBuffs } from './buffs';
import { elapseEffects } from './effects';
import { elapseSummons } from './summons';
import { ageAreas } from './areas';
import { endConcentration, endConcentrationFor } from './concentration';
import { rechargeDawn } from './recharge';
import { followDaylight } from './daylight';
import { burnDown } from './torches';
import { elapseForms } from './forms';
import { elapseBardic } from './bardic';
import { elapseRage } from './classFeatures';
import { elapseSacred } from './sacredWeapon';
import { lapseOffers } from './reroll';
import { mbElapse } from './mbBroken';
import { passMadness } from './madness';
import { mealsOverTime, type TripMeals } from './meals';

/**
 * Spielzeit auf dem Server (shared/gametime.ts): gespeichert in `adventures.game_time`.
 * Nur die SL stellt sie; Spieler bekommen sie nur eingeblendet (rooms.broadcastTime).
 */

export type TimeMessage = Extract<ClientMessage, { type: `time.${string}` }>;

const STEP_KEY = { days: 'logTimeDays', hours: 'logTimeHours', minutes: 'logTimeMinutes' } as const;
const STEP_TEXT = { days: 'Tag(e)', hours: 'Stunde(n)', minutes: 'Minute(n)' } as const;

export function loadTime(ctx: ConditionCtx): GameTime {
  const row = ctx.db.prepare('SELECT game_time FROM adventures WHERE id = ?').get(ctx.advId) as
    { game_time: string } | undefined;
  return normalizeGameTime(parseJson<unknown>(row?.game_time, {}));
}

function save(ctx: ConditionCtx, t: GameTime): void {
  ctx.db
    .prepare('UPDATE adventures SET game_time = ? WHERE id = ?')
    .run(JSON.stringify(t), ctx.advId);
  ctx.rooms.broadcastTime(ctx.advId, t);
}

/** Tag im Protokoll: mit Kalender das Datum (Textschlüssel `…Date`), sonst der gezählte Tag. */
function dateParams(
  ctx: ConditionCtx,
  gameDay: number,
): { text: string; keySuffix: '' | 'Date'; params: Record<string, string | number> } {
  const { calendar } = loadCalendar(ctx);
  if (!calendar) return { text: `Tag ${gameDay}`, keySuffix: '', params: { day: gameDay } };
  const { day, ...rest } = dateOfDay(calendar, gameDay);
  const month = calendar.months[rest.month]!.name;
  const year = yearText(calendar, rest.year);
  return { text: `${day}. ${month} ${year}`, keySuffix: 'Date', params: { day, month, year } };
}

/** Protokoll: eingeblendet für alle, sonst nur für die SL. `step` null/negativ = gesetzt. */
function log(ctx: ConditionCtx, t: GameTime, step: number | null, rounds?: number): void {
  const clock = clockText(t.seconds);
  const date = dateParams(ctx, timeParts(t.seconds).day);
  const when = `${date.text}, ${clock}`;
  const post = (text: string, key: string, params: Record<string, string | number>): void =>
    void ctx.post({
      kind: 'system',
      text,
      i18n: { key: `${key}${date.keySuffix}`, params: { ...params, ...date.params, clock } },
      roll: null,
      hidden: !t.shown,
      characterName: null,
      target: null,
    });
  if (step === null || step < 0) return post(`Spielzeit gesetzt: ${when}.`, 'logTimeSet', {});
  if (rounds !== undefined)
    return post(`Der Kampf dauerte ${rounds} Runde(n) – jetzt ${when}.`, 'logTimeRounds', {
      n: rounds,
    });
  const { unit, n } = stepUnit(step);
  post(`Es vergehen ${n} ${STEP_TEXT[unit]} – jetzt ${when}.`, STEP_KEY[unit], { n });
}

/** Wirkungen und Beschwörungen altern lassen; abgelaufene Konzentration endet. */
function elapse(ctx: ConditionCtx, seconds: number): void {
  const rounds = Math.floor(seconds / ROUND_SECONDS);
  if (rounds <= 0) return;
  const casters = new Set([...elapseBuffs(ctx, rounds), ...elapseSummons(ctx, rounds)]);
  for (const key of casters) endConcentration(ctx, key, 'expired');
  elapseEffects(ctx, rounds);
  elapseRage(ctx, rounds);
  elapseSacred(ctx, rounds);
  for (const castId of ageAreas(ctx, rounds)) endConcentrationFor(ctx, castId, 'expired');
}

/**
 * Zeit vorstellen (negativ = zurückstellen, ohne Ablauf). Wirkungen altern mit, außer beim
 * Kampfende (`combatRounds` gesetzt). Jede überschrittene Morgendämmerung lädt Gegenstände auf,
 * jeder Tageswechsel kostet Rationen (`trip` = Mahlzeiten der Reise).
 */
export function advanceTime(
  ctx: ConditionCtx,
  seconds: number,
  combatRounds?: number,
  trip?: TripMeals,
): void {
  if (seconds === 0) return;
  const before = loadTime(ctx);
  const next = { ...before, seconds: clampGameSeconds(before.seconds + seconds) };
  if (next.seconds === before.seconds) return;
  save(ctx, next);
  log(ctx, next, seconds, combatRounds);
  announceEvents(ctx, timeParts(before.seconds).day, timeParts(next.seconds).day, next.shown);
  // Morgendämmerung: Ladungen magischer Gegenstände (nur beim Vorstellen).
  rechargeDawn(ctx, dawnsBetween(before.seconds, next.seconds));
  // Lichter brennen auch für die Kampfrunden ab (im Kampf selbst zählt sie niemand).
  burnDown(ctx, 'game', next.seconds - before.seconds);
  elapseForms(ctx, next.seconds - before.seconds);
  elapseBardic(ctx, next.seconds - before.seconds);
  lapseOffers(ctx, ['focus', 'death', 'clock']);
  if (seconds > 0) mbElapse(ctx, next.seconds);
  passMadness(ctx, before.seconds, next.seconds, true);
  if (combatRounds === undefined && seconds > 0) elapse(ctx, next.seconds - before.seconds);
  // Nach Gestalten: Wer gerade zurückverwandelt ist, isst wieder mit.
  if (seconds > 0) mealsOverTime(ctx, before.seconds, next.seconds, next.meals === true, trip);
  // Erst jetzt: Eine inzwischen erloschene Fackel darf in der neuen Nacht nichts mehr zeigen.
  followDaylight(ctx);
}

/** Kampfende: gespielte Runden als Spielzeit (6 s je Runde, Wirkungen zählten schon je Zug). */
export function advanceCombatTime(ctx: ConditionCtx, round: number): void {
  if (round > 0) advanceTime(ctx, round * ROUND_SECONDS, round);
}

/** Nachrichten `time.*` (Rechte prüft actions.ts: nur SL). */
export function handleTime(ctx: ConditionCtx, msg: TimeMessage): void {
  switch (msg.type) {
    case 'time.advance':
      advanceTime(ctx, msg.seconds);
      return;
    case 'time.set': {
      const before = loadTime(ctx);
      const next = { ...before, seconds: msg.seconds };
      save(ctx, next);
      passMadness(ctx, before.seconds, next.seconds, false);
      followDaylight(ctx);
      log(ctx, next, null);
      return;
    }
    case 'time.meals': {
      const { meals: _old, ...before } = loadTime(ctx);
      save(ctx, msg.on ? { ...before, meals: true } : before);
      return;
    }
    case 'time.show': {
      const before = loadTime(ctx);
      if (before.shown === msg.shown) return;
      save(ctx, { ...before, shown: msg.shown });
      ctx.rooms.broadcastCalendar(ctx.advId, loadCalendar(ctx), msg.shown);
      return;
    }
  }
}
