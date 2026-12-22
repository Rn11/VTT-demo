import {
  CALENDAR_EVENTS_MAX,
  eventsBetween,
  normalizeCalendar,
  normalizeGameTime,
  type CalendarData,
  type CalendarEvent,
  type ClientMessage,
} from '@vtt/shared';
import { newId } from './db';
import { parseJson } from './repo';
import { ActionError } from './actions';
import { followDaylight } from './daylight';
import type { ConditionCtx } from './conditions';

/**
 * Kalender der Spielwelt (`adventures.calendar`, shared/calendar.ts). Nur die SL ändert ihn;
 * was Spieler sehen, filtert rooms.broadcastCalendar.
 */

export type CalendarMessage = Extract<ClientMessage, { type: `calendar.${string}` }>;

/** So viele Titel nennt eine Protokollzeile höchstens. */
const ANNOUNCE_MAX = 10;

export function loadCalendar(ctx: Pick<ConditionCtx, 'db' | 'advId'>): CalendarData {
  const row = ctx.db.prepare('SELECT calendar FROM adventures WHERE id = ?').get(ctx.advId) as
    { calendar: string } | undefined;
  return normalizeCalendar(parseJson<unknown>(row?.calendar, null));
}

function save(ctx: ConditionCtx, data: CalendarData): void {
  ctx.db
    .prepare('UPDATE adventures SET calendar = ? WHERE id = ?')
    .run(JSON.stringify(data), ctx.advId);
  const row = ctx.db.prepare('SELECT game_time FROM adventures WHERE id = ?').get(ctx.advId) as
    { game_time: string } | undefined;
  const { shown } = normalizeGameTime(parseJson<unknown>(row?.game_time, {}));
  ctx.rooms.broadcastCalendar(ctx.advId, data, shown);
  // Jahreszeit und Mond können sich geändert haben.
  followDaylight(ctx);
}

/** Einträge der erreichten Tage melden: freigegebene für alle, verdeckte nur für die SL. */
export function announceEvents(
  ctx: ConditionCtx,
  dayBefore: number,
  dayNow: number,
  timeShown: boolean,
): void {
  const { calendar, events } = loadCalendar(ctx);
  if (!calendar || dayNow <= dayBefore) return;
  const reached = [
    ...new Set([...eventsBetween(calendar, events, dayBefore + 1, dayNow).values()].flat()),
  ];
  const post = (list: CalendarEvent[], hidden: boolean) => {
    if (list.length === 0) return;
    const more = list.length > ANNOUNCE_MAX ? ' …' : '';
    const titles =
      list
        .slice(0, ANNOUNCE_MAX)
        .map((e) => e.title)
        .join(', ') + more;
    ctx.post({
      kind: 'system',
      text: `📅 Kalender: ${titles}`,
      i18n: { key: 'logCalendar', params: { titles } },
      roll: null,
      hidden,
      characterName: null,
      target: null,
    });
  };
  post(
    reached.filter((e) => e.shown),
    !timeShown,
  );
  post(
    reached.filter((e) => !e.shown),
    true,
  );
}

/** Nachrichten `calendar.*` (Rechte prüft actions.ts: nur SL). */
export function handleCalendar(ctx: ConditionCtx, msg: CalendarMessage): void {
  const data = loadCalendar(ctx);
  switch (msg.type) {
    case 'calendar.set':
      save(ctx, { ...data, calendar: msg.calendar });
      return;
    case 'calendar.saveEvent': {
      const { id } = msg;
      if (id === undefined) {
        if (data.events.length >= CALENDAR_EVENTS_MAX)
          throw new ActionError('tooManyCalendarEvents');
        save(ctx, { ...data, events: [...data.events, { ...msg.event, id: newId() }] });
        return;
      }
      if (!data.events.some((e) => e.id === id))
        throw new ActionError('notFound', { what: 'calendarEvent' });
      const events = data.events.map((e) => (e.id === id ? { ...msg.event, id } : e));
      save(ctx, { ...data, events });
      return;
    }
    case 'calendar.deleteEvent':
      save(ctx, { ...data, events: data.events.filter((e) => e.id !== msg.id) });
      return;
  }
}
